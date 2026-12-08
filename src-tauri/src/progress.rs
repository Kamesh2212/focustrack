//! Progress (#34): streaks, achievements and a weekly review.
//!
//! Everything is worked out from what FocusTrack already records (usage,
//! focus sessions, limits, urges), across all your synced devices, so nothing
//! new is stored except the goal you set for a week (a shared setting).

use crate::analytics;
use crate::db;
use crate::shared_store;
use chrono::{Datelike, Duration, NaiveDate, Timelike, Weekday};
use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;
use std::collections::{BTreeMap, HashSet};

const GOALS_KEY: &str = "week_goals";
/// How far back streaks look.
const LOOKBACK_DAYS: i64 = 120;
/// How many days the history dots on a streak show.
const RECENT_DAYS: i64 = 21;

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct Streak {
    /// `focus` | `limits`
    pub kind: String,
    /// Days in a row up to today (today counts once it qualifies).
    pub days: i64,
    pub best: i64,
    /// False when it can't apply yet (no limits set).
    pub available: bool,
    /// The last `RECENT_DAYS` days, oldest first (the last is today): did each qualify?
    pub recent: Vec<bool>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct Achievement {
    pub id: String,
    pub title: String,
    pub detail: String,
    pub earned: bool,
    /// 0 to 1.
    pub progress: f64,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct CategoryChange {
    pub name: String,
    pub secs: i64,
    pub prev_secs: i64,
    /// Percent change, rounded (negative: less than the week before).
    pub pct: i64,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct WeekReview {
    /// Monday and Sunday of the week.
    pub from: String,
    pub to: String,
    /// The week isn't over yet.
    pub partial: bool,
    pub active_secs: i64,
    pub prev_active_secs: i64,
    pub productive_secs: i64,
    pub prev_productive_secs: i64,
    pub distracting_secs: i64,
    pub prev_distracting_secs: i64,
    pub focus_secs: i64,
    pub focus_sessions: i64,
    pub urges_resisted: i64,
    pub urges: i64,
    /// The day with the most productive time.
    pub best_day: Option<(String, i64)>,
    /// Distracting categories, biggest drop first.
    pub changes: Vec<CategoryChange>,
    /// The goal set for this week: distracting time under this many minutes.
    pub goal_mins: Option<i64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS), ts(export, rename = "ProgressData"))]
pub struct Progress {
    pub streaks: Vec<Streak>,
    pub achievements: Vec<Achievement>,
    pub this_week: WeekReview,
    pub last_week: WeekReview,
}

fn fmt(d: NaiveDate) -> String {
    d.format(db::DAY_FMT).to_string()
}

pub fn monday(d: NaiveDate) -> NaiveDate {
    d - Duration::days(d.weekday().num_days_from_monday() as i64)
}

/// Longest and current run of qualifying days (today counts once it qualifies;
/// a day not done yet doesn't break the run).
pub fn runs(days: &HashSet<NaiveDate>, today: NaiveDate, first: NaiveDate) -> (i64, i64) {
    let mut current = 0;
    let mut d = if days.contains(&today) {
        today
    } else {
        today - Duration::days(1)
    };
    while d >= first && days.contains(&d) {
        current += 1;
        d -= Duration::days(1);
    }
    let (mut best, mut run) = (0, 0);
    let mut d = first;
    while d <= today {
        if days.contains(&d) {
            run += 1;
            best = best.max(run);
        } else {
            run = 0;
        }
        d += Duration::days(1);
    }
    (current, best.max(current))
}

fn first_day(conn: &Connection) -> rusqlite::Result<Option<NaiveDate>> {
    let first: Option<String> = conn
        .query_row("SELECT MIN(day) FROM usage_sessions", [], |r| r.get(0))
        .optional()?
        .flatten();
    Ok(first.and_then(|d| analytics::parse_day(&d).ok()))
}

fn focus_days(conn: &Connection, from: NaiveDate) -> rusqlite::Result<HashSet<NaiveDate>> {
    let mut stmt = conn.prepare(
        "SELECT DISTINCT day FROM focus_sessions WHERE kind = 'focus' AND completed = 1 AND day >= ?1",
    )?;
    let days = stmt
        .query_map(params![fmt(from)], |r| r.get::<_, String>(0))?
        .filter_map(Result::ok)
        .filter_map(|d| analytics::parse_day(&d).ok())
        .collect();
    Ok(days)
}

/// Days no daily limit was exceeded, from the first day with any usage.
fn days_within_limits(
    conn: &Connection,
    from: NaiveDate,
    today: NaiveDate,
) -> rusqlite::Result<HashSet<NaiveDate>> {
    let mut out = HashSet::new();
    let mut d = from;
    while d <= today {
        let over = crate::limits::limit_status(conn, &fmt(d))?
            .iter()
            .filter(|l| l.enabled && !l.weekly())
            .any(|l| l.exceeded());
        if !over {
            out.insert(d);
        }
        d += Duration::days(1);
    }
    Ok(out)
}

fn has_daily_limits(conn: &Connection) -> rusqlite::Result<bool> {
    conn.prepare("SELECT 1 FROM usage_limits WHERE enabled = 1 AND period = 'day'")?
        .exists([])
}

/// Whether each of the last `RECENT_DAYS` days qualified, oldest first (the last is today).
fn recent(days: &HashSet<NaiveDate>, today: NaiveDate) -> Vec<bool> {
    (0..RECENT_DAYS)
        .rev()
        .map(|back| days.contains(&(today - Duration::days(back))))
        .collect()
}

pub fn streaks(conn: &Connection, today: NaiveDate) -> rusqlite::Result<Vec<Streak>> {
    let start = today - Duration::days(LOOKBACK_DAYS);
    let first = first_day(conn)?.map_or(today, |f| f.max(start));
    let focus = focus_days(conn, start)?;
    let (days, best) = runs(&focus, today, start);
    let mut out = vec![Streak {
        kind: "focus".into(),
        days,
        best,
        available: true,
        recent: recent(&focus, today),
    }];
    let available = has_daily_limits(conn)?;
    let within = if available {
        days_within_limits(conn, first, today)?
    } else {
        HashSet::new()
    };
    let (days, best) = if available {
        runs(&within, today, first)
    } else {
        (0, 0)
    };
    out.push(Streak {
        kind: "limits".into(),
        days,
        best,
        available,
        recent: recent(&within, today),
    });
    Ok(out)
}

fn split(
    conn: &Connection,
    from: &str,
    to: &str,
) -> rusqlite::Result<(i64, i64, Vec<analytics::CategoryUsage>)> {
    let cats = analytics::category_usage(conn, from, to)?;
    let (p, d) = analytics::productive_split(&cats);
    Ok((p, d, cats))
}

fn pct(now: i64, before: i64) -> i64 {
    if before <= 0 {
        0
    } else {
        ((now - before) as f64 * 100.0 / before as f64).round() as i64
    }
}

fn goals(conn: &Connection) -> rusqlite::Result<BTreeMap<String, i64>> {
    Ok(shared_store::get(conn, GOALS_KEY)?.unwrap_or_default())
}

/// Sets (or clears, with None) the goal for the week starting `week`
/// (a Monday): distracting time under `mins`. Syncs to every device.
pub fn set_goal(conn: &Connection, week: NaiveDate, mins: Option<i64>) -> Result<(), String> {
    if week.weekday() != Weekday::Mon {
        return Err("A week starts on Monday".into());
    }
    if mins.is_some_and(|m| !(0..=7 * 24 * 60).contains(&m)) {
        return Err("Choose up to 168 hours".into());
    }
    let mut all = goals(conn).map_err(|e| e.to_string())?;
    match mins {
        Some(m) => all.insert(fmt(week), m),
        None => all.remove(&fmt(week)),
    };
    // Only the last few weeks matter.
    while all.len() > 12 {
        let oldest = all.keys().next().cloned().unwrap_or_default();
        all.remove(&oldest);
    }
    shared_store::set(conn, GOALS_KEY, &all).map_err(|e| e.to_string())
}

/// The review of the week starting `week` (a Monday), compared with the week
/// before. A week still under way is compared with the same days of the week
/// before (Monday to Wednesday with Monday to Wednesday).
pub fn review(
    conn: &Connection,
    week: NaiveDate,
    today: NaiveDate,
) -> rusqlite::Result<WeekReview> {
    let (from, to) = (week, week + Duration::days(6));
    let days_so_far = (to.min(today) - from).num_days().clamp(0, 6);
    let pf = week - Duration::days(7);
    let pt = pf + Duration::days(days_so_far);
    let (f, t, pfs, pts) = (fmt(from), fmt(to), fmt(pf), fmt(pt));
    let (active, _) = analytics::totals(conn, &f, &t)?;
    let (prev_active, _) = analytics::totals(conn, &pfs, &pts)?;
    let (productive, distracting, cats) = split(conn, &f, &t)?;
    let (prev_productive, prev_distracting, prev_cats) = split(conn, &pfs, &pts)?;
    let (focus_secs, focus_sessions) = crate::focus::totals(conn, &f, &t)?;
    let urges = crate::mindful::summary(conn, &f, &t)?;

    let mut best_day: Option<(String, i64)> = None;
    let mut d = from;
    while d <= to.min(today) {
        let day = fmt(d);
        let (p, _, _) = split(conn, &day, &day)?;
        if p > 0 && best_day.as_ref().is_none_or(|b| p > b.1) {
            best_day = Some((day, p));
        }
        d += Duration::days(1);
    }

    let mut changes: Vec<CategoryChange> = cats
        .iter()
        .chain(prev_cats.iter())
        .filter(|c| c.kind == "distracting")
        .map(|c| c.name.clone())
        .collect::<std::collections::BTreeSet<_>>()
        .into_iter()
        .map(|name| {
            let secs = cats.iter().find(|c| c.name == name).map_or(0, |c| c.secs);
            let prev_secs = prev_cats
                .iter()
                .find(|c| c.name == name)
                .map_or(0, |c| c.secs);
            CategoryChange {
                pct: pct(secs, prev_secs),
                name,
                secs,
                prev_secs,
            }
        })
        // At least half an hour the week before, for a change to mean much.
        .filter(|c| c.prev_secs >= 1800)
        .collect();
    changes.sort_by_key(|c| c.pct);

    Ok(WeekReview {
        from: f,
        to: t,
        partial: today < to,
        active_secs: active,
        prev_active_secs: prev_active,
        productive_secs: productive,
        prev_productive_secs: prev_productive,
        distracting_secs: distracting,
        prev_distracting_secs: prev_distracting,
        focus_secs,
        focus_sessions,
        urges_resisted: urges.resisted,
        urges: urges.blocked + urges.resisted + urges.opened,
        best_day,
        changes,
        goal_mins: goals(conn)?.get(&fmt(week)).copied(),
    })
}

fn achievement(id: &str, title: &str, detail: String, progress: f64) -> Achievement {
    let progress = progress.clamp(0.0, 1.0);
    Achievement {
        id: id.into(),
        title: title.into(),
        detail,
        earned: progress >= 1.0,
        progress,
    }
}

pub fn achievements(
    conn: &Connection,
    streaks: &[Streak],
    last_week: &WeekReview,
) -> rusqlite::Result<Vec<Achievement>> {
    let (sessions, focus_secs): (i64, i64) = conn.query_row(
        "SELECT COUNT(*), COALESCE(SUM(actual_secs), 0) FROM focus_sessions WHERE kind = 'focus' AND completed = 1",
        [],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    let resisted: i64 = conn.query_row(
        "SELECT COUNT(*) FROM urges WHERE outcome = 'resisted'",
        [],
        |r| r.get(0),
    )?;
    let best = |kind: &str| {
        streaks
            .iter()
            .find(|s| s.kind == kind)
            .map_or(0, |s| s.best)
    };
    let hours = focus_secs as f64 / 3600.0;
    let mut out = vec![
        achievement(
            "first_focus",
            "First focus session",
            "Finish a focus session.".into(),
            sessions as f64,
        ),
        achievement(
            "focus_10",
            "Ten sessions",
            format!("Finish 10 focus sessions ({sessions} so far)."),
            sessions as f64 / 10.0,
        ),
        achievement(
            "focus_hours_25",
            "25 hours of focus",
            format!("{hours:.0} of 25 hours focused."),
            hours / 25.0,
        ),
        achievement(
            "focus_week",
            "A week of focus",
            format!(
                "Focus every day for 7 days in a row (best: {}).",
                best("focus")
            ),
            best("focus") as f64 / 7.0,
        ),
        achievement(
            "limits_week",
            "Seven days within limits",
            format!(
                "Stay within all your daily limits for 7 days in a row (best: {}).",
                best("limits")
            ),
            best("limits") as f64 / 7.0,
        ),
        achievement(
            "urges_10",
            "Let it go",
            format!("Say \"Not now\" to a pause 10 times ({resisted} so far)."),
            resisted as f64 / 10.0,
        ),
    ];
    // "Gaming down 20%": the biggest drop in a distracting category last week.
    let cut = last_week.changes.first().filter(|c| c.pct <= -20);
    out.push(achievement(
        "cut_back",
        &match cut {
            Some(c) => format!("{} down {}%", c.name, -c.pct),
            None => "Cut back 20%".to_string(),
        },
        match cut {
            Some(c) => format!(
                "Last week: {} on {}, down from {}.",
                crate::focusfirst::fmt_left(c.secs),
                c.name,
                crate::focusfirst::fmt_left(c.prev_secs)
            ),
            None => "Spend 20% less time on a distracting category than the week before.".into(),
        },
        if cut.is_some() { 1.0 } else { 0.0 },
    ));
    let met = last_week
        .goal_mins
        .map(|m| last_week.distracting_secs <= m * 60);
    out.push(achievement(
        "week_goal",
        "Weekly goal met",
        match last_week.goal_mins {
            Some(m) => format!(
                "Last week's goal: under {} of distracting time ({} used).",
                crate::focusfirst::fmt_left(m * 60),
                crate::focusfirst::fmt_left(last_week.distracting_secs)
            ),
            None => "Set a goal for the week and keep to it.".into(),
        },
        if met == Some(true) { 1.0 } else { 0.0 },
    ));
    Ok(out)
}

pub fn progress(conn: &Connection, today: NaiveDate) -> rusqlite::Result<Progress> {
    let _all = db::device_view(conn, None)?;
    let streaks = streaks(conn, today)?;
    let this_week = review(conn, monday(today), today)?;
    let last_week = review(conn, monday(today) - Duration::days(7), today)?;
    let achievements = achievements(conn, &streaks, &last_week)?;
    Ok(Progress {
        streaks,
        achievements,
        this_week,
        last_week,
    })
}

/// The Sunday-evening (or Monday) notification for the week that ends.
pub fn weekly_notice(
    conn: &Connection,
    now: chrono::NaiveDateTime,
) -> rusqlite::Result<Option<(String, String)>> {
    let today = now.date();
    let week = match today.weekday() {
        Weekday::Sun if now.hour() >= 19 => monday(today),
        Weekday::Mon => monday(today) - Duration::days(7),
        _ => return Ok(None),
    };
    let _all = db::device_view(conn, None)?;
    let r = review(conn, week, today)?;
    if r.active_secs == 0 {
        return Ok(None);
    }
    let key = format!("weekly-review:{}", r.from);
    if !db::mark_notified_everywhere(conn, &key, &key, &r.from)? {
        return Ok(None);
    }
    let change = pct(r.distracting_secs, r.prev_distracting_secs);
    let body = format!(
        "{} on screen, {} productive, {} distracting{}. Set a goal for next week in FocusTrack \u{2192} Profile \u{2192} Achievements.",
        crate::focusfirst::fmt_left(r.active_secs),
        crate::focusfirst::fmt_left(r.productive_secs),
        crate::focusfirst::fmt_left(r.distracting_secs),
        if r.prev_distracting_secs > 0 && change != 0 {
            format!(" ({}{change}% vs the week before)", if change > 0 { "+" } else { "" })
        } else {
            String::new()
        }
    );
    Ok(Some(("Your week in review".into(), body)))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::SpanKind;

    fn day(d: u32) -> NaiveDate {
        NaiveDate::from_ymd_opt(2026, 11, d).unwrap()
    }

    #[test]
    fn recent_marks_last_21_days() {
        let days: HashSet<NaiveDate> = [day(25), day(27)].into_iter().collect();
        let r = recent(&days, day(27));
        assert_eq!(r.len(), 21);
        assert_eq!(r[18..], [true, false, true]);
        assert_eq!(r.iter().filter(|&&x| x).count(), 2);
        assert_eq!(recent(&HashSet::new(), day(27)), vec![false; 21]);
    }

    #[test]
    fn runs_count_today_once_it_qualifies() {
        let days: HashSet<NaiveDate> = [20, 21, 22, 25, 26, 27].into_iter().map(day).collect();
        assert_eq!(runs(&days, day(27), day(1)), (3, 3));
        assert_eq!(runs(&days, day(28), day(1)), (3, 3), "today not done yet");
        assert_eq!(runs(&days, day(29), day(1)), (0, 3), "yesterday missed");
        let more: HashSet<NaiveDate> = (10..=19).map(day).chain(days.iter().copied()).collect();
        assert_eq!(runs(&more, day(27), day(1)).1, 13);
    }

    #[test]
    fn the_week_is_compared_with_the_one_before() {
        let conn = db::open_in_memory().unwrap();
        let t = |d: u32, h: u32| day(d).and_hms_opt(h, 0, 0).unwrap();
        let (game, _) =
            db::get_or_create_app(&conn, "game.exe", "", || "Game".into(), t(16, 9)).unwrap();
        let (code, _) =
            db::get_or_create_app(&conn, "code.exe", "", || "Code".into(), t(16, 9)).unwrap();
        let cat = |name: &str| -> i64 {
            conn.query_row("SELECT id FROM categories WHERE name = ?1", [name], |r| {
                r.get(0)
            })
            .unwrap()
        };
        conn.execute(
            "UPDATE applications SET category_id = ?1 WHERE id = ?2",
            params![cat("Gaming"), game],
        )
        .unwrap();
        conn.execute(
            "UPDATE applications SET category_id = ?1 WHERE id = ?2",
            params![cat("Development"), code],
        )
        .unwrap();
        let used = |app: i64, d: u32, mins: i64| {
            let id = db::insert_usage(&conn, app, t(d, 10)).unwrap();
            db::update_span(
                &conn,
                SpanKind::Usage,
                id,
                t(d, 10),
                t(d, 10) + Duration::minutes(mins),
            )
            .unwrap();
        };
        // Week of 16 Nov: 5 h of games. Week of 23 Nov: 2 h of games, 3 h of code.
        used(game, 17, 300);
        used(game, 24, 120);
        used(code, 25, 120);
        used(code, 26, 60);
        set_goal(&conn, day(23), Some(180)).unwrap();
        assert!(
            set_goal(&conn, day(24), Some(60)).is_err(),
            "weeks start on Monday"
        );

        let r = review(&conn, day(23), day(29)).unwrap();
        assert_eq!(
            (r.from.as_str(), r.to.as_str(), r.partial),
            ("2026-11-23", "2026-11-29", false)
        );
        assert_eq!(r.distracting_secs, 7200);
        assert_eq!(r.prev_distracting_secs, 18000);
        assert_eq!(r.productive_secs, 10800);
        assert_eq!(r.best_day, Some(("2026-11-25".to_string(), 7200)));
        assert_eq!(r.changes[0].name, "Gaming");
        assert_eq!(r.changes[0].pct, -60);
        assert_eq!(r.goal_mins, Some(180));
        // On Tuesday, the week so far is compared with Monday and Tuesday before.
        let tue = review(&conn, day(23), day(24)).unwrap();
        assert!(tue.partial);
        assert_eq!(
            (tue.distracting_secs, tue.prev_distracting_secs),
            (7200, 18000)
        );
        let mon = review(&conn, day(23), day(23)).unwrap();
        assert_eq!(mon.prev_distracting_secs, 0, "the 17th was a Tuesday");

        let streaks = streaks(&conn, day(29)).unwrap();
        assert!(!streaks[1].available, "no limits: no limits streak");
        let a = achievements(&conn, &streaks, &r).unwrap();
        let get = |id: &str| a.iter().find(|x| x.id == id).unwrap().clone();
        assert!(get("cut_back").earned);
        assert_eq!(get("cut_back").title, "Gaming down 60%");
        assert!(
            get("week_goal").earned,
            "2 h of distracting time, under the 3 h goal"
        );
        assert!(!get("first_focus").earned);
    }

    #[test]
    fn the_limits_streak_breaks_on_a_day_over_a_limit() {
        let conn = db::open_in_memory().unwrap();
        let t = |d: u32| day(d).and_hms_opt(20, 0, 0).unwrap();
        let (game, _) =
            db::get_or_create_app(&conn, "game.exe", "", || "Game".into(), t(20)).unwrap();
        conn.execute(
            "INSERT INTO usage_limits (target_type, target_id, daily_limit_secs, action) VALUES ('app', ?1, 3600, 'block')",
            params![game],
        )
        .unwrap();
        for (d, mins) in [(20, 30), (21, 90), (22, 30), (23, 20), (24, 10)] {
            let id = db::insert_usage(&conn, game, t(d)).unwrap();
            db::update_span(
                &conn,
                SpanKind::Usage,
                id,
                t(d),
                t(d) + Duration::minutes(mins),
            )
            .unwrap();
        }
        let s = streaks(&conn, day(24)).unwrap();
        assert_eq!(
            (s[1].days, s[1].best, s[1].available),
            (3, 3, true),
            "the 21st went over"
        );
    }
}
