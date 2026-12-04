//! Sending: this device's records waiting to be uploaded, and marking them
//! synced once the server acknowledges them.

use super::*;

/// Where a pushed record came from, to mark it synced once acknowledged.
pub(super) enum Source {
    Table(&'static str),
    Tombstone,
    Device,
    /// An app's or website's category: (table, key column, key).
    Category(&'static str, &'static str, String),
}

pub(super) struct Outgoing {
    pub(super) env: Envelope,
    pub(super) source: Source,
}

pub(super) fn s(r: &rusqlite::Row, i: usize) -> rusqlite::Result<String> {
    r.get::<_, Option<String>>(i).map(|v| v.unwrap_or_default())
}

/// This device's records waiting to be uploaded (at most `limit`).
pub(super) fn collect_pending(
    conn: &Connection,
    key: &AccountKey,
    limit: usize,
) -> rusqlite::Result<Vec<Outgoing>> {
    let me = device::id(conn)?;
    let mut out: Vec<Outgoing> = Vec::new();
    let own = db::OWN_DEVICE;
    let lim = limit as i64;
    let seal = |out: &mut Vec<Outgoing>,
                id: String,
                kind: &str,
                day: String,
                version: i64,
                hlc: Option<String>,
                deleted: bool,
                body: Value,
                source: Source| {
        out.push(Outgoing {
            env: Envelope::seal(
                key,
                &id,
                kind,
                &me,
                &day,
                version.max(1),
                hlc,
                deleted,
                &body,
            ),
            source,
        });
    };

    // The device record (name and status), whenever it changed.
    let name = device::name(conn);
    let dev_version: i64 = setting(conn, "device_record_version")
        .and_then(|v| v.parse().ok())
        .unwrap_or(0);
    if setting(conn, "device_record_synced").as_deref()
        != Some(&format!("{dev_version}:{}", device_signature(conn)))
    {
        seal(
            &mut out,
            me.clone(),
            kind::DEVICE,
            today(),
            dev_version + 1,
            None,
            false,
            json!({
                "name": name,
                "platform": device::PLATFORM,
                "appVersion": env!("CARGO_PKG_VERSION"),
                "paused": setting(conn, "paused").as_deref() == Some("1"),
                "syncError": setting(conn, "sync_error"),
            }),
            Source::Device,
        );
    }

    // Remote controls for devices (#66).
    let mut stmt = conn.prepare(
        "SELECT uuid, version, hlc, target, pause_tracking, sync_enabled FROM device_controls
         WHERE version > synced_version LIMIT ?1",
    )?;
    let rows = stmt.query_map(params![lim], |r| {
        Ok((
            s(r, 0)?,
            r.get::<_, i64>(1)?,
            r.get::<_, Option<String>>(2)?,
            json!({ "target": s(r, 3)?, "pauseTracking": r.get::<_, i64>(4)? != 0,
                    "syncEnabled": r.get::<_, i64>(5)? != 0 }),
        ))
    })?;
    for row in rows {
        let (id, v, h, body) = row?;
        seal(
            &mut out,
            id,
            kind::DEVICE_CONTROL,
            today(),
            v,
            h,
            false,
            body,
            Source::Table("device_controls"),
        );
    }

    let mut stmt = conn.prepare(&format!(
        "SELECT s.uuid, s.day, s.version, a.app_key, a.exe_name, COALESCE(a.exe_path, ''), a.display_name,
                s.start_time, s.end_time, s.duration_secs
         FROM usage_sessions s JOIN applications a ON a.id = s.app_id
         WHERE s.device_id = {own} AND s.version > s.synced_version ORDER BY s.id LIMIT ?1"
    ))?;
    let rows = stmt.query_map(params![lim], |r| {
        Ok((
            s(r, 0)?,
            s(r, 1)?,
            r.get::<_, i64>(2)?,
            json!({ "appKey": s(r, 3)?, "exe": s(r, 4)?, "path": s(r, 5)?, "name": s(r, 6)?,
                    "start": s(r, 7)?, "end": s(r, 8)?, "secs": r.get::<_, i64>(9)? }),
        ))
    })?;
    for row in rows {
        let (id, day, v, body) = row?;
        seal(
            &mut out,
            id,
            kind::USAGE,
            day,
            v,
            None,
            false,
            body,
            Source::Table("usage_sessions"),
        );
    }

    let mut stmt = conn.prepare(&format!(
        "SELECT uuid, day, version, start_time, end_time, duration_secs FROM idle_periods
         WHERE device_id = {own} AND version > synced_version ORDER BY id LIMIT ?1"
    ))?;
    let rows = stmt.query_map(params![lim], |r| {
        Ok((
            s(r, 0)?,
            s(r, 1)?,
            r.get::<_, i64>(2)?,
            json!({ "start": s(r, 3)?, "end": s(r, 4)?, "secs": r.get::<_, i64>(5)? }),
        ))
    })?;
    for row in rows {
        let (id, day, v, body) = row?;
        seal(
            &mut out,
            id,
            kind::IDLE,
            day,
            v,
            None,
            false,
            body,
            Source::Table("idle_periods"),
        );
    }

    let mut stmt = conn.prepare(&format!(
        "SELECT s.uuid, s.day, s.version, w.domain, s.browser, s.start_time, s.end_time, s.duration_secs
         FROM website_sessions s JOIN websites w ON w.id = s.website_id
         WHERE s.device_id = {own} AND s.version > s.synced_version ORDER BY s.id LIMIT ?1"
    ))?;
    let rows = stmt.query_map(params![lim], |r| {
        Ok((
            s(r, 0)?,
            s(r, 1)?,
            r.get::<_, i64>(2)?,
            json!({ "domain": s(r, 3)?, "browser": s(r, 4)?, "start": s(r, 5)?, "end": s(r, 6)?,
                    "secs": r.get::<_, i64>(7)? }),
        ))
    })?;
    for row in rows {
        let (id, day, v, body) = row?;
        seal(
            &mut out,
            id,
            kind::SITE,
            day,
            v,
            None,
            false,
            body,
            Source::Table("website_sessions"),
        );
    }

    let mut stmt = conn.prepare(&format!(
        "SELECT uuid, day, version, label, kind, planned_secs, start_time, end_time, actual_secs, completed,
                mode, subject, goal_text, block_distracting, task, paused
         FROM focus_sessions WHERE device_id = {own} AND version > synced_version ORDER BY id LIMIT ?1"
    ))?;
    let rows = stmt.query_map(params![lim], |r| {
        Ok((
            s(r, 0)?,
            s(r, 1)?,
            r.get::<_, i64>(2)?,
            json!({ "label": s(r, 3)?, "kind": s(r, 4)?, "plannedSecs": r.get::<_, i64>(5)?,
                    "start": s(r, 6)?, "end": r.get::<_, Option<String>>(7)?, "actualSecs": r.get::<_, i64>(8)?,
                    "completed": r.get::<_, i64>(9)? != 0, "mode": s(r, 10)?, "subject": r.get::<_, Option<String>>(11)?,
                    "goalText": r.get::<_, Option<String>>(12)?, "blocking": r.get::<_, i64>(13)? != 0,
                    "task": r.get::<_, Option<String>>(14)?, "paused": r.get::<_, i64>(15)? != 0 }),
        ))
    })?;
    for row in rows {
        let (id, day, v, body) = row?;
        seal(
            &mut out,
            id,
            kind::FOCUS,
            day,
            v,
            None,
            false,
            body,
            Source::Table("focus_sessions"),
        );
    }

    let mut stmt = conn.prepare(
        "SELECT l.uuid, l.version, l.hlc, l.target_type, a.app_key, a.exe_name, COALESCE(a.exe_path, ''),
                a.display_name, w.domain, l.daily_limit_secs, l.warn_pct, l.action, l.enabled, l.reach,
                l.label, l.members, l.day_secs, l.period
         FROM usage_limits l
         LEFT JOIN applications a ON l.target_type = 'app' AND a.id = l.target_id
         LEFT JOIN websites w ON l.target_type = 'website' AND w.id = l.target_id
         WHERE l.version > l.synced_version LIMIT ?1",
    )?;
    let rows = stmt.query_map(params![lim], |r| {
        Ok((
            s(r, 0)?,
            r.get::<_, i64>(1)?,
            r.get::<_, Option<String>>(2)?,
            json!({ "targetType": s(r, 3)?, "appKey": s(r, 4)?, "exe": s(r, 5)?, "path": s(r, 6)?,
                    "name": s(r, 7)?, "domain": s(r, 8)?, "dailyLimitSecs": r.get::<_, i64>(9)?,
                    "warnPct": r.get::<_, i64>(10)?, "action": s(r, 11)?, "enabled": r.get::<_, i64>(12)? != 0,
                    "reach": s(r, 13)?, "label": r.get::<_, Option<String>>(14)?,
                    "members": serde_json::from_str::<Value>(&s(r, 15)?).unwrap_or_else(|_| json!([])),
                    "daySecs": serde_json::from_str::<Value>(&s(r, 16)?).unwrap_or_else(|_| json!([])),
                    "period": s(r, 17)? }),
        ))
    })?;
    for row in rows {
        let (id, v, h, body) = row?;
        seal(
            &mut out,
            id,
            kind::LIMIT,
            today(),
            v,
            h,
            false,
            body,
            Source::Table("usage_limits"),
        );
    }

    let mut stmt = conn.prepare(
        "SELECT g.uuid, g.version, g.hlc, g.kind, c.name, g.target, g.title, g.enabled
         FROM goals g LEFT JOIN categories c ON c.id = g.category_id
         WHERE g.version > g.synced_version LIMIT ?1",
    )?;
    let rows = stmt.query_map(params![lim], |r| {
        Ok((
            s(r, 0)?,
            r.get::<_, i64>(1)?,
            r.get::<_, Option<String>>(2)?,
            json!({ "kind": s(r, 3)?, "category": r.get::<_, Option<String>>(4)?, "target": r.get::<_, i64>(5)?,
                    "title": r.get::<_, Option<String>>(6)?, "enabled": r.get::<_, i64>(7)? != 0 }),
        ))
    })?;
    for row in rows {
        let (id, v, h, body) = row?;
        seal(
            &mut out,
            id,
            kind::GOAL,
            today(),
            v,
            h,
            false,
            body,
            Source::Table("goals"),
        );
    }

    let mut stmt = conn.prepare(
        "SELECT k.uuid, k.version, k.hlc, g.uuid, k.day FROM goal_checks k JOIN goals g ON g.id = k.goal_id
         WHERE k.version > k.synced_version LIMIT ?1",
    )?;
    let rows = stmt.query_map(params![lim], |r| {
        Ok((
            s(r, 0)?,
            r.get::<_, i64>(1)?,
            r.get::<_, Option<String>>(2)?,
            s(r, 4)?,
            json!({ "goal": s(r, 3)?, "day": s(r, 4)? }),
        ))
    })?;
    for row in rows {
        let (id, v, h, day, body) = row?;
        seal(
            &mut out,
            id,
            kind::GOAL_CHECK,
            day,
            v,
            h,
            false,
            body,
            Source::Table("goal_checks"),
        );
    }

    // Blocking profiles (#62).
    let mut stmt = conn.prepare(
        "SELECT uuid, version, hlc, name, mode, categories, apps, sites, unblock_on_breaks, end_early, builtin
         FROM block_profiles WHERE version > synced_version LIMIT ?1",
    )?;
    let list = |r: &rusqlite::Row, i: usize| -> rusqlite::Result<Value> {
        Ok(serde_json::from_str(&s(r, i)?).unwrap_or_else(|_| json!([])))
    };
    let rows = stmt.query_map(params![lim], |r| {
        Ok((
            s(r, 0)?,
            r.get::<_, i64>(1)?,
            r.get::<_, Option<String>>(2)?,
            json!({ "name": s(r, 3)?, "mode": s(r, 4)?, "categories": list(r, 5)?, "apps": list(r, 6)?,
                    "sites": list(r, 7)?, "unblockOnBreaks": r.get::<_, i64>(8)? != 0,
                    "endEarly": s(r, 9)?, "builtin": r.get::<_, i64>(10)? != 0 }),
        ))
    })?;
    for row in rows {
        let (id, v, h, body) = row?;
        seal(
            &mut out,
            id,
            kind::PROFILE,
            today(),
            v,
            h,
            false,
            body,
            Source::Table("block_profiles"),
        );
    }

    // Focus sessions shared between devices (#71).
    let mut stmt = conn.prepare(
        "SELECT uuid, version, hlc, plan, profile_uuid, start_utc, planned_end_utc, devices, origin, ended_utc, ended_early
         FROM focus_runs WHERE version > synced_version LIMIT ?1",
    )?;
    let rows = stmt.query_map(params![lim], |r| {
        let parse = |t: String| serde_json::from_str::<Value>(&t).unwrap_or(Value::Null);
        Ok((
            s(r, 0)?,
            r.get::<_, i64>(1)?,
            r.get::<_, Option<String>>(2)?,
            json!({ "plan": parse(s(r, 3)?), "profile": r.get::<_, Option<String>>(4)?,
                    "start": r.get::<_, i64>(5)?, "plannedEnd": r.get::<_, i64>(6)?,
                    "devices": parse(s(r, 7)?), "origin": s(r, 8)?, "ended": r.get::<_, Option<i64>>(9)?,
                    "endedEarly": r.get::<_, i64>(10)? != 0 }),
        ))
    })?;
    for row in rows {
        let (id, v, h, body) = row?;
        seal(
            &mut out,
            id,
            kind::FOCUS_RUN,
            today(),
            v,
            h,
            false,
            body,
            Source::Table("focus_runs"),
        );
    }

    // Settings for every device (Focus first).
    let mut stmt = conn.prepare(
        "SELECT uuid, version, hlc, key, value FROM shared_settings WHERE version > synced_version LIMIT ?1",
    )?;
    let rows = stmt.query_map(params![lim], |r| {
        Ok((
            s(r, 0)?,
            r.get::<_, i64>(1)?,
            r.get::<_, Option<String>>(2)?,
            json!({ "key": s(r, 3)?, "value": s(r, 4)? }),
        ))
    })?;
    for row in rows {
        let (id, v, h, body) = row?;
        seal(
            &mut out,
            id,
            kind::SETTING,
            today(),
            v,
            h,
            false,
            body,
            Source::Table("shared_settings"),
        );
    }

    // Notifications already shown on a device (#72).
    let mut stmt = conn.prepare(
        "SELECT uuid, version, hlc, key, day FROM shared_notices WHERE version > synced_version LIMIT ?1",
    )?;
    let rows = stmt.query_map(params![lim], |r| {
        Ok((
            s(r, 0)?,
            r.get::<_, i64>(1)?,
            r.get::<_, Option<String>>(2)?,
            s(r, 4)?,
            json!({ "key": s(r, 3)?, "day": s(r, 4)? }),
        ))
    })?;
    for row in rows {
        let (id, v, h, day, body) = row?;
        seal(
            &mut out,
            id,
            kind::NOTICE,
            day,
            v,
            h,
            false,
            body,
            Source::Table("shared_notices"),
        );
    }

    // Categories the user picked for apps and websites (#62).
    let mut stmt = conn.prepare(
        "SELECT a.app_key, a.cat_version, a.cat_hlc, a.exe_name, COALESCE(a.exe_path, ''), a.display_name, c.name
         FROM applications a LEFT JOIN categories c ON c.id = a.category_id
         WHERE a.cat_version > a.cat_synced LIMIT ?1",
    )?;
    let rows = stmt.query_map(params![lim], |r| {
        Ok((
            s(r, 0)?,
            r.get::<_, i64>(1)?,
            r.get::<_, Option<String>>(2)?,
            json!({ "appKey": s(r, 0)?, "exe": s(r, 3)?, "path": s(r, 4)?, "name": s(r, 5)?,
                    "category": r.get::<_, Option<String>>(6)? }),
        ))
    })?;
    for row in rows {
        let (key, v, h, body) = row?;
        seal(
            &mut out,
            focustrack_sync_proto::name_id("app_category", &key),
            kind::APP_CATEGORY,
            today(),
            v,
            h,
            false,
            body,
            Source::Category("applications", "app_key", key),
        );
    }
    let mut stmt = conn.prepare(
        "SELECT w.domain, w.cat_version, w.cat_hlc, c.name
         FROM websites w LEFT JOIN categories c ON c.id = w.category_id
         WHERE w.cat_version > w.cat_synced LIMIT ?1",
    )?;
    let rows = stmt.query_map(params![lim], |r| {
        Ok((
            s(r, 0)?,
            r.get::<_, i64>(1)?,
            r.get::<_, Option<String>>(2)?,
            json!({ "domain": s(r, 0)?, "category": r.get::<_, Option<String>>(3)? }),
        ))
    })?;
    for row in rows {
        let (domain, v, h, body) = row?;
        seal(
            &mut out,
            focustrack_sync_proto::name_id("site_category", &domain.to_ascii_lowercase()),
            kind::SITE_CATEGORY,
            today(),
            v,
            h,
            false,
            body,
            Source::Category("websites", "domain", domain),
        );
    }

    let mut stmt = conn.prepare(
        "SELECT uuid, kind, day, hlc, version FROM sync_tombstones WHERE synced = 0 LIMIT ?1",
    )?;
    let rows = stmt.query_map(params![lim], |r| {
        Ok((s(r, 0)?, s(r, 1)?, s(r, 2)?, s(r, 3)?, r.get::<_, i64>(4)?))
    })?;
    for row in rows {
        let (id, k, day, h, v) = row?;
        let k: &'static str = match k.as_str() {
            "limit" => kind::LIMIT,
            "goal" => kind::GOAL,
            "profile" => kind::PROFILE,
            "focus_run" => kind::FOCUS_RUN,
            "notice" => kind::NOTICE,
            "setting" => kind::SETTING,
            _ => kind::GOAL_CHECK,
        };
        seal(
            &mut out,
            id,
            k,
            day,
            v,
            Some(h),
            true,
            json!({}),
            Source::Tombstone,
        );
    }

    out.truncate(limit);
    Ok(out)
}

/// Marks acknowledged records as synced (only if they haven't changed since).
pub(super) fn mark_synced(
    conn: &Connection,
    sent: &[Outgoing],
    acked: &HashMap<String, i64>,
) -> rusqlite::Result<()> {
    for o in sent {
        let Some(&v) = acked.get(&o.env.id) else {
            continue;
        };
        match &o.source {
            Source::Table(t) => {
                conn.execute(
                    &format!("UPDATE {t} SET synced_version = ?2 WHERE uuid = ?1 AND version = ?2"),
                    params![o.env.id, v],
                )?;
            }
            Source::Tombstone => {
                conn.execute(
                    "UPDATE sync_tombstones SET synced = 1 WHERE uuid = ?1 AND version = ?2",
                    params![o.env.id, v],
                )?;
            }
            Source::Category(t, col, key) => {
                conn.execute(
                    &format!(
                        "UPDATE {t} SET cat_synced = ?2 WHERE {col} = ?1 AND cat_version = ?2"
                    ),
                    params![key, v],
                )?;
            }
            Source::Device => {
                db::set_setting(conn, "device_record_version", &v.to_string())?;
                db::set_setting(
                    conn,
                    "device_record_synced",
                    &format!("{v}:{}", device_signature(conn)),
                )?;
            }
        }
    }
    Ok(())
}
