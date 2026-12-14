//! The user's devices: listing, renaming and removing them, and remote
//! controls (pause tracking, turn sync off) from one device to another.

use super::*;

/// What this device publishes about itself; the device record is re-sent when it changes.
pub(super) fn device_signature(conn: &Connection) -> String {
    format!(
        "{}|{}|{}|{}",
        env!("CARGO_PKG_VERSION"),
        device::name(conn),
        setting(conn, "paused").as_deref() == Some("1"),
        setting(conn, "sync_error").unwrap_or_default()
    )
}

/// A remote control from another device (or this one). Applies it here when
/// it targets this device: pause tracking, or turn sync off (#66).
pub(super) fn apply_control(
    conn: &Connection,
    env: &Envelope,
    b: &Value,
) -> rusqlite::Result<bool> {
    let target = str_of(b, "target").to_string();
    if target.is_empty() {
        return Ok(false);
    }
    let local: Option<String> = conn
        .query_row(
            "SELECT hlc FROM device_controls WHERE target = ?1",
            params![target],
            |r| r.get(0),
        )
        .optional()?;
    if local
        .as_deref()
        .is_some_and(|h| !hlc::newer(env.hlc.as_deref().unwrap_or(""), h))
    {
        return Ok(false);
    }
    let (pause, sync) = (
        bool_of(b, "pauseTracking"),
        b.get("syncEnabled")
            .and_then(Value::as_bool)
            .unwrap_or(true),
    );
    conn.execute(
        "INSERT INTO device_controls (target, uuid, pause_tracking, sync_enabled, hlc, version, synced_version)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)
         ON CONFLICT(target) DO UPDATE SET uuid = excluded.uuid, pause_tracking = excluded.pause_tracking,
             sync_enabled = excluded.sync_enabled, hlc = excluded.hlc, version = excluded.version,
             synced_version = excluded.synced_version",
        params![target, env.id, pause, sync, env.hlc, env.version],
    )?;
    if target == device::id(conn)? {
        let now = chrono::Utc::now().timestamp_millis();
        crate::pause_log::set_paused(conn, pause, now)?;
        if !sync {
            db::set_setting(conn, "sync_enabled", "0")?;
        }
    }
    Ok(true)
}

/// Pauses tracking or turns sync off on a device (this one or another). Another
/// device applies it at its next sync. Sync turned off remotely can only be
/// turned back on from that device.
pub fn set_device_control(
    handle: &SyncHandle,
    conn: &Connection,
    target: &str,
    pause_tracking: Option<bool>,
    sync_enabled: Option<bool>,
) -> Result<(), String> {
    let e = |e: rusqlite::Error| e.to_string();
    let me = device::id(conn).map_err(e)?;
    let current: Option<(i64, i64, i64)> = conn
        .query_row(
            "SELECT pause_tracking, sync_enabled, version FROM device_controls WHERE target = ?1",
            params![target],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .optional()
        .map_err(e)?;
    let (pause0, sync0, version) = current.unwrap_or((0, 1, 0));
    let pause = pause_tracking.unwrap_or(pause0 != 0);
    let sync = sync_enabled.unwrap_or(sync0 != 0);
    let hlc = format!("{}:0:{me}", chrono::Utc::now().timestamp_millis());
    conn.execute(
        "INSERT INTO device_controls (target, uuid, pause_tracking, sync_enabled, hlc, version, synced_version)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, 0)
         ON CONFLICT(target) DO UPDATE SET pause_tracking = excluded.pause_tracking,
             sync_enabled = excluded.sync_enabled, hlc = excluded.hlc, version = excluded.version",
        params![
            target,
            focustrack_sync_proto::name_id("device_control", target),
            pause,
            sync,
            hlc,
            version + 1
        ],
    )
    .map_err(e)?;
    if target == me {
        db::set_setting(conn, "paused", if pause { "1" } else { "0" }).map_err(e)?;
    }
    handle.wake();
    Ok(())
}

/// Devices on the account, with names and status from their device records.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS), ts(export, rename = "SyncDevice"))]
pub struct DeviceRow {
    pub id: String,
    pub name: String,
    pub platform: String,
    pub app_version: String,
    /// When the device last talked to the server (≈ last sync).
    pub last_seen: Option<String>,
    /// Synced in the last few minutes.
    pub online: bool,
    /// Its newest recorded usage that this device has.
    pub last_activity: Option<String>,
    /// Tracking is paused on it.
    pub paused: bool,
    /// The last sync problem it reported.
    pub sync_error: Option<String>,
    /// Sync was turned off for it from another device.
    pub sync_disabled: bool,
    pub current: bool,
}

pub fn devices(handle: &SyncHandle, conn: &Connection) -> Result<Vec<DeviceRow>, String> {
    let e = |e: rusqlite::Error| e.to_string();
    let list: Vec<DeviceInfo> = call(handle, conn, |c| c.devices()).map_err(|e| e.to_string())?;
    type Known = (String, bool, Option<String>);
    let known: HashMap<String, Known> = conn
        .prepare("SELECT id, name, paused, sync_error FROM devices")
        .and_then(|mut s| {
            s.query_map([], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    (r.get(1)?, r.get::<_, i64>(2)? != 0, r.get(3)?),
                ))
            })?
            .collect::<Result<HashMap<_, _>, _>>()
        })
        .map_err(e)?;
    let disabled: HashMap<String, bool> = conn
        .prepare("SELECT target, sync_enabled FROM device_controls")
        .and_then(|mut s| {
            s.query_map([], |r| {
                Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)? == 0))
            })?
            .collect::<Result<HashMap<_, _>, _>>()
        })
        .map_err(e)?;
    let last_activity = |id: &str| -> Option<String> {
        conn.query_row(
            "SELECT MAX(end_time) FROM usage_sessions WHERE device_id = ?1",
            params![id],
            |r| r.get(0),
        )
        .ok()
        .flatten()
    };
    let now = chrono::Utc::now();
    Ok(list
        .into_iter()
        .map(|d| {
            let k = known.get(&d.id);
            let online = d.current
                || d.last_seen
                    .as_deref()
                    .and_then(|t| chrono::DateTime::parse_from_rfc3339(t).ok())
                    .is_some_and(|t| (now - t.with_timezone(&chrono::Utc)).num_minutes() < 3);
            DeviceRow {
                name: if d.current {
                    device::name(conn)
                } else {
                    k.map(|k| k.0.clone())
                        .filter(|n| !n.is_empty())
                        .unwrap_or_else(|| "Unnamed device".into())
                },
                online,
                last_activity: last_activity(&d.id),
                paused: if d.current {
                    setting(conn, "paused").as_deref() == Some("1")
                } else {
                    k.is_some_and(|k| k.1)
                },
                sync_error: if d.current {
                    setting(conn, "sync_error")
                } else {
                    k.and_then(|k| k.2.clone())
                },
                sync_disabled: !d.current && disabled.get(&d.id).copied().unwrap_or(false),
                id: d.id,
                platform: d.platform,
                app_version: d.app_version,
                last_seen: d.last_seen,
                current: d.current,
            }
        })
        .collect())
}

pub fn remove_device(handle: &SyncHandle, conn: &Connection, id: &str) -> Result<(), String> {
    call(handle, conn, |c| c.remove_device(id)).map_err(|e| e.to_string())?;
    Ok(())
}

pub fn rename_device(handle: &SyncHandle, conn: &Connection, name: &str) -> Result<(), String> {
    let name = name.trim();
    if name.is_empty() || name.chars().count() > 40 {
        return Err("Give this device a name of up to 40 characters".into());
    }
    db::set_setting(conn, device::NAME_KEY, name).map_err(|e| e.to_string())?;
    handle.wake();
    refresh_status(handle, conn);
    Ok(())
}
