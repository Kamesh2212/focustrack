//! Receiving: applying other devices' records to the local tables.

use super::*;

/// Applies other devices' records. Runs inside the caller's transaction.
pub(super) fn apply(
    conn: &Connection,
    key: &AccountKey,
    records: &[Envelope],
) -> rusqlite::Result<(usize, usize)> {
    let me = device::id(conn)?;
    let mut applied = 0;
    let mut unreadable = 0;
    let mut newest_seen: u64 = 0;
    db::set_setting(conn, "sync_applying", "1")?;
    for env in records {
        if env.device == me {
            continue;
        }
        if let Some(h) = env.hlc.as_deref().and_then(hlc::Hlc::parse) {
            newest_seen = newest_seen.max(h.wall_ms);
        }
        if env.deleted {
            apply_delete(conn, env)?;
            applied += 1;
            continue;
        }
        let body: Value = match env.open(key) {
            Ok(b) => b,
            Err(_) => {
                unreadable += 1;
                continue;
            }
        };
        if apply_one(conn, env, &body)? {
            applied += 1;
        }
    }
    if newest_seen > 0 {
        let seen: u64 = setting(conn, "hlc_seen")
            .and_then(|v| v.parse().ok())
            .unwrap_or(0);
        if newest_seen > seen {
            db::set_setting(conn, "hlc_seen", &newest_seen.to_string())?;
        }
    }
    db::set_setting(conn, "sync_applying", "0")?;
    Ok((applied, unreadable))
}

pub(super) fn table_for(k: &str) -> Option<&'static str> {
    Some(match k {
        kind::USAGE => "usage_sessions",
        kind::IDLE => "idle_periods",
        kind::SITE => "website_sessions",
        kind::FOCUS => "focus_sessions",
        kind::LIMIT => "usage_limits",
        kind::GOAL => "goals",
        kind::GOAL_CHECK => "goal_checks",
        kind::PROFILE => "block_profiles",
        kind::FOCUS_RUN => "focus_runs",
        kind::NOTICE => "shared_notices",
        kind::SETTING => "shared_settings",
        _ => return None,
    })
}

/// The local row's (version, hlc) for a record, if present.
pub(super) fn local(
    conn: &Connection,
    table: &str,
    uuid: &str,
) -> rusqlite::Result<Option<(i64, Option<String>)>> {
    let hlc_col = if db::SHARED_TABLES.contains(&table) {
        "hlc"
    } else {
        "NULL"
    };
    conn.query_row(
        &format!("SELECT version, {hlc_col} FROM {table} WHERE uuid = ?1"),
        params![uuid],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )
    .optional()
}

/// Whether an incoming record should replace the local copy.
pub(super) fn incoming_wins(env: &Envelope, local: &Option<(i64, Option<String>)>) -> bool {
    match local {
        None => true,
        Some((v, h)) => {
            if kind::is_shared(&env.kind) {
                hlc::newer(env.hlc.as_deref().unwrap_or(""), h.as_deref().unwrap_or(""))
            } else {
                env.version > *v
            }
        }
    }
}

pub(super) fn apply_delete(conn: &Connection, env: &Envelope) -> rusqlite::Result<()> {
    let Some(t) = table_for(&env.kind) else {
        return Ok(());
    };
    let l = local(conn, t, &env.id)?;
    if l.is_some() && incoming_wins(env, &l) {
        conn.execute(&format!("DELETE FROM {t} WHERE uuid = ?1"), params![env.id])?;
    }
    Ok(())
}

pub(super) fn str_of<'a>(b: &'a Value, k: &str) -> &'a str {
    b.get(k).and_then(Value::as_str).unwrap_or("")
}

pub(super) fn int_of(b: &Value, k: &str) -> i64 {
    b.get(k).and_then(Value::as_i64).unwrap_or(0)
}

pub(super) fn bool_of(b: &Value, k: &str) -> bool {
    b.get(k).and_then(Value::as_bool).unwrap_or(false)
}

pub(super) fn opt_str(b: &Value, k: &str) -> Option<String> {
    b.get(k).and_then(Value::as_str).map(str::to_string)
}

pub(super) fn app_id(conn: &Connection, b: &Value) -> rusqlite::Result<i64> {
    let start = db::parse_time(str_of(b, "start")).unwrap_or_else(now);
    let name = str_of(b, "name").to_string();
    let exe = str_of(b, "exe");
    let (id, _) = db::get_or_create_app(conn, exe, str_of(b, "path"), || name, start)?;
    Ok(id)
}

/// Applies one record; returns whether anything changed.
pub(super) fn apply_one(conn: &Connection, env: &Envelope, b: &Value) -> rusqlite::Result<bool> {
    if env.kind == kind::PURGE {
        // Another device deleted history; remove our copies too (#67).
        let device = opt_str(b, "device");
        purge_local(conn, str_of(b, "until"), device.as_deref())?;
        return Ok(true);
    }
    if env.kind == kind::DEVICE {
        conn.execute(
            "INSERT INTO devices (id, name, platform, app_version, last_seen, paused, sync_error)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
             ON CONFLICT(id) DO UPDATE SET name = excluded.name, platform = excluded.platform,
                 app_version = excluded.app_version, last_seen = excluded.last_seen,
                 paused = excluded.paused, sync_error = excluded.sync_error",
            params![
                env.device,
                str_of(b, "name"),
                str_of(b, "platform"),
                str_of(b, "appVersion"),
                db::fmt_time(now()),
                bool_of(b, "paused"),
                opt_str(b, "syncError")
            ],
        )?;
        return Ok(true);
    }
    if env.kind == kind::DEVICE_CONTROL {
        return apply_control(conn, env, b);
    }
    if env.kind == kind::APP_CATEGORY || env.kind == kind::SITE_CATEGORY {
        return apply_category(conn, env, b);
    }
    let Some(t) = table_for(&env.kind) else {
        return Ok(false); // a newer app's record kind: ignore
    };
    let l = local(conn, t, &env.id)?;
    if !incoming_wins(env, &l) {
        return Ok(false);
    }
    let (dev, v) = (&env.device, env.version);
    match env.kind.as_str() {
        kind::USAGE => {
            let app = app_id(conn, b)?;
            conn.execute(
                "INSERT INTO usage_sessions (app_id, day, start_time, end_time, duration_secs, uuid, device_id, version, synced_version)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?8)
                 ON CONFLICT(uuid) DO UPDATE SET app_id = excluded.app_id, day = excluded.day, start_time = excluded.start_time,
                     end_time = excluded.end_time, duration_secs = excluded.duration_secs, version = excluded.version,
                     synced_version = excluded.synced_version",
                params![app, env.day, str_of(b, "start"), str_of(b, "end"), int_of(b, "secs"), env.id, dev, v],
            )?;
        }
        kind::IDLE => {
            conn.execute(
                "INSERT INTO idle_periods (day, start_time, end_time, duration_secs, uuid, device_id, version, synced_version)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)
                 ON CONFLICT(uuid) DO UPDATE SET day = excluded.day, start_time = excluded.start_time, end_time = excluded.end_time,
                     duration_secs = excluded.duration_secs, version = excluded.version, synced_version = excluded.synced_version",
                params![env.day, str_of(b, "start"), str_of(b, "end"), int_of(b, "secs"), env.id, dev, v],
            )?;
        }
        kind::SITE => {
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
        }
        kind::FOCUS => {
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
        }
        kind::LIMIT => {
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
                        opt_str(b, "label")
                            .filter(|l| !l.trim().is_empty() && l.chars().count() <= 60),
                        serde_json::to_string(&members).unwrap_or_else(|_| "[]".into()),
                        env.id
                    ],
                )?;
            }
        }
        kind::GOAL => {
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
        }
        kind::GOAL_CHECK => {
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
        }
        kind::SETTING => {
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
        }
        kind::NOTICE => {
            conn.execute(
                "INSERT INTO shared_notices (key, day, uuid, device_id, version, synced_version, hlc)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?5, ?6)
                 ON CONFLICT(uuid) DO UPDATE SET device_id = excluded.device_id, version = excluded.version,
                     synced_version = excluded.synced_version, hlc = excluded.hlc
                 ON CONFLICT(key, day) DO NOTHING",
                params![str_of(b, "key"), str_of(b, "day"), env.id, dev, v, env.hlc],
            )?;
        }
        kind::FOCUS_RUN => {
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
        }
        kind::PROFILE => {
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
        }
        _ => return Ok(false),
    }
    Ok(true)
}

/// A focus session shared with other devices is running (#71).
pub(super) fn focus_run_active(conn: &Connection) -> bool {
    conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM focus_runs WHERE ended_utc IS NULL AND planned_end_utc > unixepoch())",
        [],
        |r| r.get(0),
    )
    .unwrap_or(false)
}

/// Another device changed the category of an app or website (#62).
pub(super) fn apply_category(
    conn: &Connection,
    env: &Envelope,
    b: &Value,
) -> rusqlite::Result<bool> {
    let app = env.kind == kind::APP_CATEGORY;
    let (table, col, key) = if app {
        ("applications", "app_key", str_of(b, "appKey"))
    } else {
        ("websites", "domain", str_of(b, "domain"))
    };
    if key.is_empty() {
        return Ok(false);
    }
    let local: Option<Option<String>> = conn
        .query_row(
            &format!("SELECT cat_hlc FROM {table} WHERE {col} = ?1"),
            params![key],
            |r| r.get(0),
        )
        .optional()?;
    if let Some(h) = &local {
        if !hlc::newer(env.hlc.as_deref().unwrap_or(""), h.as_deref().unwrap_or("")) {
            return Ok(false);
        }
    }
    let category: Option<i64> = match opt_str(b, "category") {
        Some(name) => match conn
            .query_row(
                "SELECT id FROM categories WHERE name = ?1",
                params![name],
                |r| r.get(0),
            )
            .optional()?
        {
            Some(id) => Some(id),
            None => return Ok(false), // a category this version doesn't have
        },
        None => None,
    };
    let id = if app {
        let name = str_of(b, "name").to_string();
        db::get_or_create_app(conn, str_of(b, "exe"), str_of(b, "path"), || name, now())?.0
    } else {
        db::get_or_create_website(conn, key, now())?
    };
    conn.execute(
        &format!("UPDATE {table} SET category_id = ?1, cat_hlc = ?2, cat_version = ?3, cat_synced = ?3 WHERE id = ?4"),
        params![category, env.hlc, env.version, id],
    )?;
    Ok(true)
}
