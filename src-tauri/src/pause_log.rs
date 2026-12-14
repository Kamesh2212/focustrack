//! When tracking was paused (#151). Phones import screen time after the fact,
//! so they need the times, not only the on/off switch: paused time is cut out
//! of every import, however late it runs.

use rusqlite::Connection;

use crate::db;

/// One pause: (from, to) in Unix milliseconds; `to` is `None` while it lasts.
pub type Pause = (i64, Option<i64>);

/// Ended pauses are forgotten after this long: Android no longer has the events.
const KEEP_MS: i64 = 31 * 86_400_000;

const LOG: &str = "pause_log";

pub fn load(conn: &Connection) -> rusqlite::Result<Vec<Pause>> {
    let mut log: Vec<Pause> = db::get_setting(conn, LOG)?
        .and_then(|v| serde_json::from_str(&v).ok())
        .unwrap_or_default();
    let paused = db::get_setting(conn, "paused")?.as_deref() == Some("1");
    // Paused before there was a log: nothing since the last import counts.
    if paused && log.iter().all(|p| p.1.is_some()) {
        let from = db::get_setting(conn, "phone_usage_since")?
            .and_then(|v| v.parse().ok())
            .unwrap_or(0);
        log.push((from, None));
    }
    Ok(log)
}

/// Pauses or resumes tracking. Whole seconds, rounded outwards, because
/// sessions are stored to the second.
pub fn set_paused(conn: &Connection, paused: bool, now_ms: i64) -> rusqlite::Result<()> {
    let mut log = load(conn)?;
    let open = log.iter_mut().find(|p| p.1.is_none());
    match (paused, open) {
        (true, None) => log.push((now_ms - now_ms.rem_euclid(1000), None)),
        (false, Some(p)) => p.1 = Some(now_ms + (-now_ms).rem_euclid(1000)),
        _ => {}
    }
    log.retain(|p| p.1.is_none_or(|to| to > now_ms - KEEP_MS));
    // The log first: an import in between then still leaves the pause out.
    let json = serde_json::to_string(&log).unwrap_or_default();
    db::set_setting(conn, LOG, &json)?;
    db::set_setting(conn, "paused", if paused { "1" } else { "0" })
}

/// The parts of `from..to` outside every pause, a second or longer.
pub fn outside(log: &[Pause], from: i64, to: i64) -> Vec<(i64, i64)> {
    let mut parts = vec![(from, to)];
    for &(a, b) in log {
        let b = b.unwrap_or(i64::MAX);
        parts = parts
            .into_iter()
            .flat_map(|(from, to)| [(from, to.min(a)), (from.max(b), to)])
            .filter(|(from, to)| to - from >= 1000)
            .collect();
    }
    parts
}

/// The paused parts of `from..to`.
pub fn within(log: &[Pause], from: i64, to: i64) -> Vec<(i64, i64)> {
    log.iter()
        .map(|&(a, b)| (a.max(from), b.unwrap_or(i64::MAX).min(to)))
        .filter(|(a, b)| a < b)
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::phone;
    use chrono::{Local, TimeZone};
    use tauri_plugin_focustrack_usage::{kind, UsageEvent};

    const BASE: i64 = 1_800_000_000_000;
    const APP: &str = "com.instagram.android";

    fn at(secs: i64) -> i64 {
        BASE + secs * 1000
    }

    /// One visit to the app from `from` to `to` (Unix ms).
    fn visit(from: i64, to: i64) -> Vec<UsageEvent> {
        [(kind::ACTIVITY_RESUMED, from), (kind::ACTIVITY_PAUSED, to)]
            .map(|(kind, time)| UsageEvent {
                package: APP.into(),
                kind,
                time,
            })
            .into()
    }

    fn import(conn: &Connection, mut events: Vec<UsageEvent>, now: i64) {
        phone::record_events(conn, &mut events, &Default::default(), &[], now).unwrap();
    }

    fn recorded_secs(conn: &Connection) -> i64 {
        conn.query_row(
            "SELECT COALESCE(SUM(strftime('%s', end_time) - strftime('%s', start_time)), 0)
             FROM usage_sessions",
            [],
            |r| r.get(0),
        )
        .unwrap()
    }

    fn conn_importing_from(ms: i64) -> Connection {
        let conn = db::open_in_memory().unwrap();
        db::set_setting(&conn, "phone_usage_since", &ms.to_string()).unwrap();
        conn
    }

    #[test]
    fn paused_time_is_cut_out_of_a_stretch_of_use() {
        let got = |log: &[Pause]| outside(log, at(10), at(100));
        let part = |from, to| (at(from), at(to));
        assert_eq!(got(&[]), [part(10, 100)]);
        assert_eq!(got(&[(at(200), Some(at(300)))]), [part(10, 100)]);
        assert_eq!(got(&[(at(0), Some(at(10)))]), [part(10, 100)]);
        assert_eq!(
            got(&[(at(30), Some(at(40))), (at(90), None)]),
            [part(10, 30), part(40, 90)]
        );
        assert_eq!(got(&[(at(0), None)]), []);
    }

    #[test]
    fn paused_time_is_not_recorded_by_a_later_import() {
        let conn = conn_importing_from(at(0));
        set_paused(&conn, true, at(60)).unwrap();
        // The app is closed and reopened, then imports while still paused.
        import(&conn, visit(at(0), at(120)), at(130));
        assert_eq!(recorded_secs(&conn), 60);
        // Resumed; the next import covers time on both sides of the resume.
        set_paused(&conn, false, at(300)).unwrap();
        import(&conn, visit(at(200), at(330)), at(400));
        assert_eq!(recorded_secs(&conn), 60 + 30);
    }

    #[test]
    fn an_app_left_open_through_a_pause_keeps_only_the_time_outside_it() {
        let conn = conn_importing_from(at(0));
        set_paused(&conn, true, at(60)).unwrap();
        let open = visit(at(0), at(600)).remove(0);
        import(&conn, vec![open], at(90));
        set_paused(&conn, false, at(500)).unwrap();
        import(&conn, visit(at(0), at(600)), at(700));
        assert_eq!(recorded_secs(&conn), 60 + 100);
    }

    #[test]
    fn a_pause_over_midnight_records_neither_day() {
        let midnight = Local
            .with_ymd_and_hms(2026, 12, 14, 0, 0, 0)
            .unwrap()
            .timestamp_millis();
        let conn = conn_importing_from(midnight - 3_600_000);
        set_paused(&conn, true, midnight - 1_800_000).unwrap();
        set_paused(&conn, false, midnight + 1_800_000).unwrap();
        import(
            &conn,
            visit(midnight - 3_600_000, midnight + 3_600_000),
            midnight + 4_000_000,
        );
        let days: Vec<(String, String)> = conn
            .prepare("SELECT start_time, end_time FROM usage_sessions ORDER BY start_time")
            .unwrap()
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))
            .unwrap()
            .collect::<Result<_, _>>()
            .unwrap();
        assert_eq!(days.len(), 2, "{days:?}");
        assert_eq!(recorded_secs(&conn), 1800 + 1800);
    }

    #[test]
    fn the_background_job_leaves_paused_time_out() {
        let dir =
            std::env::temp_dir().join(format!("ft-pause-{}", focustrack_sync_proto::new_id()));
        std::fs::create_dir_all(&dir).unwrap();
        let now = Local::now().timestamp_millis();
        {
            let conn = db::open(&dir.join("focustrack.db")).unwrap();
            set_paused(&conn, true, now - 900_000).unwrap();
        }
        let input = serde_json::json!({ "events": [
            { "package": APP, "kind": kind::ACTIVITY_RESUMED, "time": now - 600_000 },
            { "package": APP, "kind": kind::ACTIVITY_PAUSED, "time": now - 300_000 },
        ]});
        let r = phone::background_run(&dir, &input.to_string());
        assert_eq!((r.imported, r.error), (0, None));
        let conn = db::open(&dir.join("focustrack.db")).unwrap();
        assert_eq!(recorded_secs(&conn), 0);
        let apps: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM applications WHERE exe_name = ?1",
                [APP],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(apps, 0, "an app only used while paused isn't listed");
        drop(conn);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn limits_still_count_paused_time_on_the_blocker() {
        let now = Local::now().naive_local();
        let noon = now.date().and_hms_opt(12, 0, 0).unwrap();
        let ms = Local.from_local_datetime(&noon).unwrap().timestamp_millis();
        let conn = conn_importing_from(ms);
        let (app, _) = db::get_or_create_app(&conn, APP, "", || "Instagram".into(), noon).unwrap();
        conn.execute(
            "INSERT INTO usage_limits (target_type, target_id, daily_limit_secs, action, reach)
             VALUES ('app', ?1, 1800, 'block', 'device')",
            [app],
        )
        .unwrap();
        set_paused(&conn, true, ms - 600_000).unwrap();
        set_paused(&conn, false, ms - 300_000).unwrap();
        let plan = phone::block_plan(&conn, noon).unwrap();
        assert_eq!(plan.limits.len(), 1);
        // The blocker adds Android's own count for these.
        assert_eq!(plan.uncounted, [(ms - 600_000, ms - 300_000)]);
    }

    #[test]
    fn a_pause_from_before_the_log_starts_at_the_last_import() {
        let conn = conn_importing_from(at(50));
        db::set_setting(&conn, "paused", "1").unwrap();
        set_paused(&conn, false, at(200)).unwrap();
        assert_eq!(load(&conn).unwrap(), [(at(50), Some(at(200)))]);
    }

    #[test]
    fn old_pauses_are_forgotten() {
        let conn = db::open_in_memory().unwrap();
        set_paused(&conn, true, at(0)).unwrap();
        set_paused(&conn, false, at(10)).unwrap();
        set_paused(&conn, true, at(10) + KEEP_MS).unwrap();
        assert_eq!(load(&conn).unwrap(), [(at(10) + KEEP_MS, None)]);
    }
}
