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
    let Some(t) = row_kind(&env.kind).map(|r| r.table) else {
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
    let Some(row) = row_kind(&env.kind) else {
        return Ok(false); // a newer app's record kind: ignore
    };
    let l = local(conn, row.table, &env.id)?;
    if !incoming_wins(env, &l) {
        return Ok(false);
    }
    (row.save)(conn, env, b)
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
