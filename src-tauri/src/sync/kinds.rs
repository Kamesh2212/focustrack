//! The records kept in one table row each, matched by `uuid`. Each kind has
//! one definition here: how this device's rows waiting to be sent are read
//! (`pending`) and how a record from another device is saved (`save`). Push
//! and pull loop over [`ROW_KINDS`], so a new kind, or a new column, is added
//! in one place. Kinds that work differently (the device record, remote
//! controls, app and site categories, purges, deletions) are in push and pull.
//!
//! What a record looks like on the wire must stay readable by older app
//! versions; `testdata/sync_snapshot.txt` pins it down.

use super::*;

/// A row of this device's, read for sending.
pub(super) struct Pending {
    pub id: String,
    /// The record's day; None for today.
    pub day: Option<String>,
    pub version: i64,
    pub hlc: Option<String>,
    pub body: Value,
}

/// One kind of record kept in a table row.
pub(super) struct RowKind {
    pub kind: &'static str,
    pub table: &'static str,
    /// This device's rows waiting to be sent (at most `limit`).
    pub pending: fn(conn: &Connection, limit: i64) -> rusqlite::Result<Vec<Pending>>,
    /// Saves another device's record (already checked to be newer); false
    /// when it was ignored.
    pub save: fn(conn: &Connection, env: &Envelope, body: &Value) -> rusqlite::Result<bool>,
}

/// Every table-backed kind, in the order they are sent.
pub(super) const ROW_KINDS: &[RowKind] = &[
    RowKind {
        kind: kind::USAGE,
        table: "usage_sessions",
        pending: usage::pending,
        save: usage::save,
    },
    RowKind {
        kind: kind::IDLE,
        table: "idle_periods",
        pending: idle::pending,
        save: idle::save,
    },
    RowKind {
        kind: kind::SITE,
        table: "website_sessions",
        pending: site::pending,
        save: site::save,
    },
    RowKind {
        kind: kind::FOCUS,
        table: "focus_sessions",
        pending: focus::pending,
        save: focus::save,
    },
    RowKind {
        kind: kind::LIMIT,
        table: "usage_limits",
        pending: limit::pending,
        save: limit::save,
    },
    RowKind {
        kind: kind::GOAL,
        table: "goals",
        pending: goal::pending,
        save: goal::save,
    },
    RowKind {
        kind: kind::GOAL_CHECK,
        table: "goal_checks",
        pending: goal_check::pending,
        save: goal_check::save,
    },
    RowKind {
        kind: kind::PROFILE,
        table: "block_profiles",
        pending: profile::pending,
        save: profile::save,
    },
    RowKind {
        kind: kind::FOCUS_RUN,
        table: "focus_runs",
        pending: focus_run::pending,
        save: focus_run::save,
    },
    RowKind {
        kind: kind::SETTING,
        table: "shared_settings",
        pending: setting::pending,
        save: setting::save,
    },
    RowKind {
        kind: kind::NOTICE,
        table: "shared_notices",
        pending: notice::pending,
        save: notice::save,
    },
];

/// The definition of a record kind, if it is kept in a table row.
pub(super) fn row_kind(kind: &str) -> Option<&'static RowKind> {
    ROW_KINDS.iter().find(|k| k.kind == kind)
}

/// An app in front: this device's history.
mod usage {
    use super::*;

    pub fn pending(conn: &Connection, limit: i64) -> rusqlite::Result<Vec<Pending>> {
        let own = db::OWN_DEVICE;
        let mut stmt = conn.prepare(&format!(
            "SELECT s.uuid, s.day, s.version, a.app_key, a.exe_name, COALESCE(a.exe_path, ''), a.display_name,
                    s.start_time, s.end_time, s.duration_secs
             FROM usage_sessions s JOIN applications a ON a.id = s.app_id
             WHERE s.device_id = {own} AND s.version > s.synced_version ORDER BY s.id LIMIT ?1"
        ))?;
        let rows = stmt.query_map(params![limit], |r| {
            Ok((
                s(r, 0)?,
                s(r, 1)?,
                r.get::<_, i64>(2)?,
                json!({ "appKey": s(r, 3)?, "exe": s(r, 4)?, "path": s(r, 5)?, "name": s(r, 6)?,
                        "start": s(r, 7)?, "end": s(r, 8)?, "secs": r.get::<_, i64>(9)? }),
            ))
        })?;
        let rows: rusqlite::Result<Vec<Pending>> = rows
            .map(|row| {
                let (id, day, v, body) = row?;
                Ok(Pending {
                    id,
                    day: Some(day),
                    version: v,
                    hlc: None,
                    body,
                })
            })
            .collect();
        rows
    }

    pub fn save(conn: &Connection, env: &Envelope, b: &Value) -> rusqlite::Result<bool> {
        let (dev, v) = (&env.device, env.version);
        let app = app_id(conn, b)?;
        conn.execute(
                "INSERT INTO usage_sessions (app_id, day, start_time, end_time, duration_secs, uuid, device_id, version, synced_version)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?8)
                 ON CONFLICT(uuid) DO UPDATE SET app_id = excluded.app_id, day = excluded.day, start_time = excluded.start_time,
                     end_time = excluded.end_time, duration_secs = excluded.duration_secs, version = excluded.version,
                     synced_version = excluded.synced_version",
                params![app, env.day, str_of(b, "start"), str_of(b, "end"), int_of(b, "secs"), env.id, dev, v],
            )?;
        Ok(true)
    }
}

/// Time away from the keyboard: this device's history.
mod idle {
    use super::*;

    pub fn pending(conn: &Connection, limit: i64) -> rusqlite::Result<Vec<Pending>> {
        let own = db::OWN_DEVICE;
        let mut stmt = conn.prepare(&format!(
            "SELECT uuid, day, version, start_time, end_time, duration_secs FROM idle_periods
             WHERE device_id = {own} AND version > synced_version ORDER BY id LIMIT ?1"
        ))?;
        let rows = stmt.query_map(params![limit], |r| {
            Ok((
                s(r, 0)?,
                s(r, 1)?,
                r.get::<_, i64>(2)?,
                json!({ "start": s(r, 3)?, "end": s(r, 4)?, "secs": r.get::<_, i64>(5)? }),
            ))
        })?;
        let rows: rusqlite::Result<Vec<Pending>> = rows
            .map(|row| {
                let (id, day, v, body) = row?;
                Ok(Pending {
                    id,
                    day: Some(day),
                    version: v,
                    hlc: None,
                    body,
                })
            })
            .collect();
        rows
    }

    pub fn save(conn: &Connection, env: &Envelope, b: &Value) -> rusqlite::Result<bool> {
        let (dev, v) = (&env.device, env.version);
        conn.execute(
                "INSERT INTO idle_periods (day, start_time, end_time, duration_secs, uuid, device_id, version, synced_version)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)
                 ON CONFLICT(uuid) DO UPDATE SET day = excluded.day, start_time = excluded.start_time, end_time = excluded.end_time,
                     duration_secs = excluded.duration_secs, version = excluded.version, synced_version = excluded.synced_version",
                params![env.day, str_of(b, "start"), str_of(b, "end"), int_of(b, "secs"), env.id, dev, v],
            )?;
        Ok(true)
    }
}

/// A website in front: this device's history.
mod site {
    use super::*;

    pub fn pending(conn: &Connection, limit: i64) -> rusqlite::Result<Vec<Pending>> {
        let own = db::OWN_DEVICE;
        let mut stmt = conn.prepare(&format!(
            "SELECT s.uuid, s.day, s.version, w.domain, s.browser, s.start_time, s.end_time, s.duration_secs
             FROM website_sessions s JOIN websites w ON w.id = s.website_id
             WHERE s.device_id = {own} AND s.version > s.synced_version ORDER BY s.id LIMIT ?1"
        ))?;
        let rows = stmt.query_map(params![limit], |r| {
            Ok((
                s(r, 0)?,
                s(r, 1)?,
                r.get::<_, i64>(2)?,
                json!({ "domain": s(r, 3)?, "browser": s(r, 4)?, "start": s(r, 5)?, "end": s(r, 6)?,
                        "secs": r.get::<_, i64>(7)? }),
            ))
        })?;
        let rows: rusqlite::Result<Vec<Pending>> = rows
            .map(|row| {
                let (id, day, v, body) = row?;
                Ok(Pending {
                    id,
                    day: Some(day),
                    version: v,
                    hlc: None,
                    body,
                })
            })
            .collect();
        rows
    }

    pub fn save(conn: &Connection, env: &Envelope, b: &Value) -> rusqlite::Result<bool> {
        let (dev, v) = (&env.device, env.version);
        let start = db::parse_time(str_of(b, "start")).unwrap_or_else(now);
        let site = db::get_or_create_website(conn, str_of(b, "domain"), start)?;
        conn.execute(
                "INSERT INTO website_sessions (website_id, browser, day, start_time, end_time, duration_secs, uuid, device_id, version, synced_version)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?9)
                 ON CONFLICT(uuid) DO UPDATE SET website_id = excluded.website_id, browser = excluded.browser, day = excluded.day,
                     start_time = excluded.start_time, end_time = excluded.end_time, duration_secs = excluded.duration_secs,
                     version = excluded.version, synced_version = excluded.synced_version",
                params![site, str_of(b, "browser"), env.day, str_of(b, "start"), str_of(b, "end"), int_of(b, "secs"), env.id, dev, v],
            )?;
        Ok(true)
    }
}

/// A finished focus or study session: this device's history.
mod focus {
    use super::*;

    pub fn pending(conn: &Connection, limit: i64) -> rusqlite::Result<Vec<Pending>> {
        let own = db::OWN_DEVICE;
        let mut stmt = conn.prepare(&format!(
            "SELECT uuid, day, version, label, kind, planned_secs, start_time, end_time, actual_secs, completed,
                    mode, subject, goal_text, block_distracting, task, paused
             FROM focus_sessions WHERE device_id = {own} AND version > synced_version ORDER BY id LIMIT ?1"
        ))?;
        let rows = stmt.query_map(params![limit], |r| {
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
        let rows: rusqlite::Result<Vec<Pending>> = rows
            .map(|row| {
                let (id, day, v, body) = row?;
                Ok(Pending {
                    id,
                    day: Some(day),
                    version: v,
                    hlc: None,
                    body,
                })
            })
            .collect();
        rows
    }

    pub fn save(conn: &Connection, env: &Envelope, b: &Value) -> rusqlite::Result<bool> {
        let (dev, v) = (&env.device, env.version);
        conn.execute(
                "INSERT INTO focus_sessions (label, kind, planned_secs, day, start_time, end_time, actual_secs, completed,
                     block_distracting, mode, subject, goal_text, uuid, device_id, version, synced_version, task, paused)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?15, ?16, ?17)
                 ON CONFLICT(uuid) DO UPDATE SET label = excluded.label, kind = excluded.kind, planned_secs = excluded.planned_secs,
                     day = excluded.day, start_time = excluded.start_time, end_time = excluded.end_time,
                     actual_secs = excluded.actual_secs, completed = excluded.completed,
                     block_distracting = excluded.block_distracting, mode = excluded.mode, subject = excluded.subject,
                     goal_text = excluded.goal_text, task = excluded.task, paused = excluded.paused,
                     version = excluded.version, synced_version = excluded.synced_version",
                params![
                    str_of(b, "label"),
                    if str_of(b, "kind") == "break" { "break" } else { "focus" },
                    int_of(b, "plannedSecs"),
                    env.day,
                    str_of(b, "start"),
                    opt_str(b, "end"),
                    int_of(b, "actualSecs"),
                    bool_of(b, "completed"),
                    bool_of(b, "blocking"),
                    if str_of(b, "mode") == "study" { "study" } else { "focus" },
                    opt_str(b, "subject"),
                    opt_str(b, "goalText"),
                    env.id,
                    dev,
                    v,
                    opt_str(b, "task"),
                    bool_of(b, "paused")
                ],
            )?;
        Ok(true)
    }
}

/// A usage limit; the newest edit wins.
mod limit {
    use super::*;

    pub fn pending(conn: &Connection, limit: i64) -> rusqlite::Result<Vec<Pending>> {
        let mut stmt = conn.prepare(
            "SELECT l.uuid, l.version, l.hlc, l.target_type, a.app_key, a.exe_name, COALESCE(a.exe_path, ''),
                    a.display_name, w.domain, l.daily_limit_secs, l.warn_pct, l.action, l.enabled, l.reach,
                    l.label, l.members, l.day_secs, l.period
             FROM usage_limits l
             LEFT JOIN applications a ON l.target_type = 'app' AND a.id = l.target_id
             LEFT JOIN websites w ON l.target_type = 'website' AND w.id = l.target_id
             WHERE l.version > l.synced_version LIMIT ?1",
        )?;
        let rows = stmt.query_map(params![limit], |r| {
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
        let rows: rusqlite::Result<Vec<Pending>> = rows
            .map(|row| {
                let (id, v, h, body) = row?;
                Ok(Pending {
                    id,
                    day: None,
                    version: v,
                    hlc: h,
                    body,
                })
            })
            .collect();
        rows
    }

    pub fn save(conn: &Connection, env: &Envelope, b: &Value) -> rusqlite::Result<bool> {
        let (dev, v) = (&env.device, env.version);
        let website = str_of(b, "targetType") == "website";
        let target = if website {
            let d = str_of(b, "domain");
            if d.is_empty() {
                return Ok(false);
            }
            db::get_or_create_website(conn, d, now())?
        } else {
            if str_of(b, "exe").is_empty() {
                return Ok(false);
            }
            app_id(conn, b)?
        };
        let tt = if website { "website" } else { "app" };
        // Two devices made a limit for the same app offline: keep the newest.
        let other: Option<(String, Option<String>)> = conn
                .query_row(
                    "SELECT uuid, hlc FROM usage_limits WHERE target_type = ?1 AND target_id = ?2 AND uuid IS NOT ?3",
                    params![tt, target, env.id],
                    |r| Ok((r.get(0)?, r.get(1)?)),
                )
                .optional()?;
        if let Some((other_id, other_hlc)) = other {
            if !hlc::newer(
                env.hlc.as_deref().unwrap_or(""),
                other_hlc.as_deref().unwrap_or(""),
            ) {
                return Ok(false);
            }
            conn.execute(
                "DELETE FROM usage_limits WHERE uuid = ?1",
                params![other_id],
            )?;
        }
        let action = match str_of(b, "action") {
            a @ ("notify" | "block" | "warn_then_block") => a,
            _ => "notify",
        };
        conn.execute(
                "INSERT INTO usage_limits (target_type, target_id, daily_limit_secs, warn_pct, block, action, enabled,
                     uuid, device_id, version, synced_version, hlc, reach)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?10, ?11, ?12)
                 ON CONFLICT(uuid) DO UPDATE SET target_type = excluded.target_type, target_id = excluded.target_id,
                     daily_limit_secs = excluded.daily_limit_secs, warn_pct = excluded.warn_pct, block = excluded.block,
                     action = excluded.action, enabled = excluded.enabled, device_id = excluded.device_id,
                     version = excluded.version, synced_version = excluded.synced_version, hlc = excluded.hlc,
                     reach = excluded.reach",
                params![
                    tt,
                    target,
                    int_of(b, "dailyLimitSecs").max(60),
                    int_of(b, "warnPct").clamp(1, 100),
                    action != "notify",
                    action,
                    bool_of(b, "enabled"),
                    env.id,
                    dev,
                    v,
                    env.hlc,
                    if str_of(b, "reach") == "all" { "all" } else { "device" }
                ],
            )?;
        // App groups (#6). Records from apps before groups have no `members`:
        // the group stays as it is.
        if let Some(m) = b.get("members") {
            let own = if website {
                str_of(b, "domain")
            } else {
                str_of(b, "exe")
            };
            let members: Vec<crate::limits::LimitMember> =
                serde_json::from_value(m.clone()).unwrap_or_default();
            let members =
                crate::limits::clean_members(&members, Some((own, tt))).unwrap_or_default();
            // #31: weekday limits and weekly budgets (records from older apps
            // have neither: they stay as they are).
            if let Some(p) = b.get("period").and_then(Value::as_str) {
                let days: Vec<Option<i64>> = b
                    .get("daySecs")
                    .and_then(|d| serde_json::from_value(d.clone()).ok())
                    .unwrap_or_default();
                let days = crate::limits::clean_day_secs(&days).unwrap_or_default();
                conn.execute(
                    "UPDATE usage_limits SET period = ?1, day_secs = ?2 WHERE uuid = ?3",
                    params![
                        if p == "week" { "week" } else { "day" },
                        serde_json::to_string(&days).unwrap_or_else(|_| "[]".into()),
                        env.id
                    ],
                )?;
            }
            conn.execute(
                "UPDATE usage_limits SET label = ?1, members = ?2 WHERE uuid = ?3",
                params![
                    opt_str(b, "label").filter(|l| !l.trim().is_empty() && l.chars().count() <= 60),
                    serde_json::to_string(&members).unwrap_or_else(|_| "[]".into()),
                    env.id
                ],
            )?;
        }
        Ok(true)
    }
}

/// A goal; the newest edit wins.
mod goal {
    use super::*;

    pub fn pending(conn: &Connection, limit: i64) -> rusqlite::Result<Vec<Pending>> {
        let mut stmt = conn.prepare(
            "SELECT g.uuid, g.version, g.hlc, g.kind, c.name, g.target, g.title, g.enabled
             FROM goals g LEFT JOIN categories c ON c.id = g.category_id
             WHERE g.version > g.synced_version LIMIT ?1",
        )?;
        let rows = stmt.query_map(params![limit], |r| {
            Ok((
                s(r, 0)?,
                r.get::<_, i64>(1)?,
                r.get::<_, Option<String>>(2)?,
                json!({ "kind": s(r, 3)?, "category": r.get::<_, Option<String>>(4)?, "target": r.get::<_, i64>(5)?,
                        "title": r.get::<_, Option<String>>(6)?, "enabled": r.get::<_, i64>(7)? != 0 }),
            ))
        })?;
        let rows: rusqlite::Result<Vec<Pending>> = rows
            .map(|row| {
                let (id, v, h, body) = row?;
                Ok(Pending {
                    id,
                    day: None,
                    version: v,
                    hlc: h,
                    body,
                })
            })
            .collect();
        rows
    }

    pub fn save(conn: &Connection, env: &Envelope, b: &Value) -> rusqlite::Result<bool> {
        let (dev, v) = (&env.device, env.version);
        let goal_kind = str_of(b, "kind");
        if !crate::goals::KINDS.contains(&goal_kind) {
            return Ok(false);
        }
        let category: Option<i64> = match opt_str(b, "category") {
            Some(name) => conn
                .query_row(
                    "SELECT id FROM categories WHERE name = ?1",
                    params![name],
                    |r| r.get(0),
                )
                .optional()?,
            None => None,
        };
        conn.execute(
                "INSERT INTO goals (kind, category_id, target, title, enabled, uuid, device_id, version, synced_version, hlc)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?8, ?9)
                 ON CONFLICT(uuid) DO UPDATE SET kind = excluded.kind, category_id = excluded.category_id,
                     target = excluded.target, title = excluded.title, enabled = excluded.enabled,
                     device_id = excluded.device_id, version = excluded.version, synced_version = excluded.synced_version,
                     hlc = excluded.hlc",
                params![goal_kind, category, int_of(b, "target"), opt_str(b, "title"), bool_of(b, "enabled"), env.id, dev, v, env.hlc],
            )?;
        Ok(true)
    }
}

/// A goal ticked off for a day.
mod goal_check {
    use super::*;

    pub fn pending(conn: &Connection, limit: i64) -> rusqlite::Result<Vec<Pending>> {
        let mut stmt = conn.prepare(
            "SELECT k.uuid, k.version, k.hlc, g.uuid, k.day FROM goal_checks k JOIN goals g ON g.id = k.goal_id
             WHERE k.version > k.synced_version LIMIT ?1",
        )?;
        let rows = stmt.query_map(params![limit], |r| {
            Ok((
                s(r, 0)?,
                r.get::<_, i64>(1)?,
                r.get::<_, Option<String>>(2)?,
                s(r, 4)?,
                json!({ "goal": s(r, 3)?, "day": s(r, 4)? }),
            ))
        })?;
        let rows: rusqlite::Result<Vec<Pending>> = rows
            .map(|row| {
                let (id, v, h, day, body) = row?;
                Ok(Pending {
                    id,
                    day: Some(day),
                    version: v,
                    hlc: h,
                    body,
                })
            })
            .collect();
        rows
    }

    pub fn save(conn: &Connection, env: &Envelope, b: &Value) -> rusqlite::Result<bool> {
        let (dev, v) = (&env.device, env.version);
        let goal: Option<i64> = conn
            .query_row(
                "SELECT id FROM goals WHERE uuid = ?1",
                params![str_of(b, "goal")],
                |r| r.get(0),
            )
            .optional()?;
        let Some(goal) = goal else {
            return Ok(false);
        };
        conn.execute(
                "INSERT INTO goal_checks (goal_id, day, uuid, device_id, version, synced_version, hlc)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?5, ?6)
                 ON CONFLICT(goal_id, day) DO UPDATE SET uuid = excluded.uuid, device_id = excluded.device_id,
                     version = excluded.version, synced_version = excluded.synced_version, hlc = excluded.hlc",
                params![goal, str_of(b, "day"), env.id, dev, v, env.hlc],
            )?;
        Ok(true)
    }
}

/// A blocking profile (#62); the newest edit wins.
mod profile {
    use super::*;

    pub fn pending(conn: &Connection, limit: i64) -> rusqlite::Result<Vec<Pending>> {
        let mut stmt = conn.prepare(
            "SELECT uuid, version, hlc, name, mode, categories, apps, sites, unblock_on_breaks, end_early, builtin
             FROM block_profiles WHERE version > synced_version LIMIT ?1",
        )?;
        let list = |r: &rusqlite::Row, i: usize| -> rusqlite::Result<Value> {
            Ok(serde_json::from_str(&s(r, i)?).unwrap_or_else(|_| json!([])))
        };
        let rows = stmt.query_map(params![limit], |r| {
            Ok((
                s(r, 0)?,
                r.get::<_, i64>(1)?,
                r.get::<_, Option<String>>(2)?,
                json!({ "name": s(r, 3)?, "mode": s(r, 4)?, "categories": list(r, 5)?, "apps": list(r, 6)?,
                        "sites": list(r, 7)?, "unblockOnBreaks": r.get::<_, i64>(8)? != 0,
                        "endEarly": s(r, 9)?, "builtin": r.get::<_, i64>(10)? != 0 }),
            ))
        })?;
        let rows: rusqlite::Result<Vec<Pending>> = rows
            .map(|row| {
                let (id, v, h, body) = row?;
                Ok(Pending {
                    id,
                    day: None,
                    version: v,
                    hlc: h,
                    body,
                })
            })
            .collect();
        rows
    }

    pub fn save(conn: &Connection, env: &Envelope, b: &Value) -> rusqlite::Result<bool> {
        let (dev, v) = (&env.device, env.version);
        let mode = str_of(b, "mode");
        let base = str_of(b, "name").trim();
        if !(mode == "block" || mode == "allow_only") || base.is_empty() {
            return Ok(false);
        }
        let end_early = match str_of(b, "endEarly") {
            e @ ("allow" | "confirm" | "strict") => e,
            _ => "confirm",
        };
        // Two devices made a profile with the same name while offline: keep both.
        let mut name = base.to_string();
        let mut n = 2;
        while conn
            .query_row(
                "SELECT 1 FROM block_profiles WHERE name = ?1 AND uuid IS NOT ?2",
                params![name, env.id],
                |_| Ok(()),
            )
            .optional()?
            .is_some()
        {
            name = format!("{base} ({n})");
            n += 1;
        }
        let list = |k: &str| {
            let v = b
                .get(k)
                .filter(|v| v.is_array())
                .cloned()
                .unwrap_or_else(|| json!([]));
            v.to_string()
        };
        conn.execute(
                "INSERT INTO block_profiles (name, mode, categories, apps, sites, unblock_on_breaks, end_early, builtin,
                     uuid, device_id, version, synced_version, hlc)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?11, ?12)
                 ON CONFLICT(uuid) DO UPDATE SET name = excluded.name, mode = excluded.mode,
                     categories = excluded.categories, apps = excluded.apps, sites = excluded.sites,
                     unblock_on_breaks = excluded.unblock_on_breaks, end_early = excluded.end_early,
                     device_id = excluded.device_id, version = excluded.version,
                     synced_version = excluded.synced_version, hlc = excluded.hlc",
                params![name, mode, list("categories"), list("apps"), list("sites"), bool_of(b, "unblockOnBreaks"),
                        end_early, bool_of(b, "builtin"), env.id, dev, v, env.hlc],
            )?;
        Ok(true)
    }
}

/// A focus session shared between devices (#71).
mod focus_run {
    use super::*;

    pub fn pending(conn: &Connection, limit: i64) -> rusqlite::Result<Vec<Pending>> {
        let mut stmt = conn.prepare(
            "SELECT uuid, version, hlc, plan, profile_uuid, start_utc, planned_end_utc, devices, origin, ended_utc, ended_early
             FROM focus_runs WHERE version > synced_version LIMIT ?1",
        )?;
        let rows = stmt.query_map(params![limit], |r| {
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
        let rows: rusqlite::Result<Vec<Pending>> = rows
            .map(|row| {
                let (id, v, h, body) = row?;
                Ok(Pending {
                    id,
                    day: None,
                    version: v,
                    hlc: h,
                    body,
                })
            })
            .collect();
        rows
    }

    pub fn save(conn: &Connection, env: &Envelope, b: &Value) -> rusqlite::Result<bool> {
        let (dev, v) = (&env.device, env.version);
        let plan = b.get("plan").cloned().unwrap_or(Value::Null);
        if serde_json::from_value::<crate::focus::FocusPlan>(plan.clone()).is_err() {
            return Ok(false);
        }
        let devices = b
            .get("devices")
            .filter(|v| v.is_array())
            .cloned()
            .unwrap_or_else(|| json!([]));
        conn.execute(
                "INSERT INTO focus_runs (plan, profile_uuid, start_utc, planned_end_utc, devices, origin, ended_utc,
                     ended_early, uuid, device_id, version, synced_version, hlc)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?11, ?12)
                 ON CONFLICT(uuid) DO UPDATE SET plan = excluded.plan, profile_uuid = excluded.profile_uuid,
                     start_utc = excluded.start_utc, planned_end_utc = excluded.planned_end_utc,
                     devices = excluded.devices, origin = excluded.origin, ended_utc = excluded.ended_utc,
                     ended_early = excluded.ended_early, device_id = excluded.device_id, version = excluded.version,
                     synced_version = excluded.synced_version, hlc = excluded.hlc",
                params![plan.to_string(), opt_str(b, "profile"), int_of(b, "start"), int_of(b, "plannedEnd"),
                        devices.to_string(), str_of(b, "origin"), b.get("ended").and_then(Value::as_i64),
                        bool_of(b, "endedEarly"), env.id, dev, v, env.hlc],
            )?;
        Ok(true)
    }
}

/// A setting for every device (Focus first, study, schedules...).
mod setting {
    use super::*;

    pub fn pending(conn: &Connection, limit: i64) -> rusqlite::Result<Vec<Pending>> {
        let mut stmt = conn.prepare(
            "SELECT uuid, version, hlc, key, value FROM shared_settings WHERE version > synced_version LIMIT ?1",
        )?;
        let rows = stmt.query_map(params![limit], |r| {
            Ok((
                s(r, 0)?,
                r.get::<_, i64>(1)?,
                r.get::<_, Option<String>>(2)?,
                json!({ "key": s(r, 3)?, "value": s(r, 4)? }),
            ))
        })?;
        let rows: rusqlite::Result<Vec<Pending>> = rows
            .map(|row| {
                let (id, v, h, body) = row?;
                Ok(Pending {
                    id,
                    day: None,
                    version: v,
                    hlc: h,
                    body,
                })
            })
            .collect();
        rows
    }

    pub fn save(conn: &Connection, env: &Envelope, b: &Value) -> rusqlite::Result<bool> {
        let (dev, v) = (&env.device, env.version);
        let key = str_of(b, "key");
        if key.is_empty() || key.len() > 64 {
            return Ok(false);
        }
        conn.execute(
                "INSERT INTO shared_settings (key, value, uuid, device_id, version, synced_version, hlc)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?5, ?6)
                 ON CONFLICT(key) DO UPDATE SET value = excluded.value, uuid = excluded.uuid,
                     device_id = excluded.device_id, version = excluded.version,
                     synced_version = excluded.synced_version, hlc = excluded.hlc",
                params![key, str_of(b, "value"), env.id, dev, v, env.hlc],
            )?;
        Ok(true)
    }
}

/// A notification already shown on one device (#72).
mod notice {
    use super::*;

    pub fn pending(conn: &Connection, limit: i64) -> rusqlite::Result<Vec<Pending>> {
        let mut stmt = conn.prepare(
            "SELECT uuid, version, hlc, key, day FROM shared_notices WHERE version > synced_version LIMIT ?1",
        )?;
        let rows = stmt.query_map(params![limit], |r| {
            Ok((
                s(r, 0)?,
                r.get::<_, i64>(1)?,
                r.get::<_, Option<String>>(2)?,
                s(r, 4)?,
                json!({ "key": s(r, 3)?, "day": s(r, 4)? }),
            ))
        })?;
        let rows: rusqlite::Result<Vec<Pending>> = rows
            .map(|row| {
                let (id, v, h, day, body) = row?;
                Ok(Pending {
                    id,
                    day: Some(day),
                    version: v,
                    hlc: h,
                    body,
                })
            })
            .collect();
        rows
    }

    pub fn save(conn: &Connection, env: &Envelope, b: &Value) -> rusqlite::Result<bool> {
        let (dev, v) = (&env.device, env.version);
        conn.execute(
                "INSERT INTO shared_notices (key, day, uuid, device_id, version, synced_version, hlc)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?5, ?6)
                 ON CONFLICT(uuid) DO UPDATE SET device_id = excluded.device_id, version = excluded.version,
                     synced_version = excluded.synced_version, hlc = excluded.hlc
                 ON CONFLICT(key, day) DO NOTHING",
                params![str_of(b, "key"), str_of(b, "day"), env.id, dev, v, env.hlc],
            )?;
        Ok(true)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::BTreeSet;

    /// Every table the database keeps in sync (its triggers maintain versions)
    /// has exactly one definition here, and the other way round: a table
    /// added on one side only would silently never sync.
    #[test]
    fn every_synced_table_has_one_kind() {
        let tables: BTreeSet<&str> = ROW_KINDS.iter().map(|k| k.table).collect();
        let synced: BTreeSet<&str> = db::OWNED_TABLES
            .iter()
            .chain(db::SHARED_TABLES)
            .copied()
            .collect();
        assert_eq!(tables, synced);
        assert_eq!(tables.len(), ROW_KINDS.len(), "a table listed twice");
        let kinds: BTreeSet<&str> = ROW_KINDS.iter().map(|k| k.kind).collect();
        assert_eq!(kinds.len(), ROW_KINDS.len(), "a kind listed twice");
    }

    /// Records of shared tables are decided by their clock (the newest edit
    /// wins), the others by version: the kind and its table must agree.
    #[test]
    fn shared_kinds_live_in_shared_tables() {
        for k in ROW_KINDS {
            assert_eq!(
                kind::is_shared(k.kind),
                db::SHARED_TABLES.contains(&k.table),
                "{} in {}",
                k.kind,
                k.table
            );
        }
    }

    #[test]
    fn kinds_are_found_by_name() {
        assert_eq!(row_kind(kind::GOAL).map(|k| k.table), Some("goals"));
        assert!(
            row_kind(kind::DEVICE).is_none(),
            "the device record works differently"
        );
        assert!(row_kind("a kind from a newer app").is_none());
    }
}
