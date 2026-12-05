//! The sync account: signing up, in and out, turning sync on and off, and
//! the account's data in the cloud (history, retention, export, deletion).

use super::*;

pub(super) fn new_device(conn: &Connection) -> rusqlite::Result<NewDevice> {
    Ok(NewDevice {
        id: device::id(conn)?,
        platform: device::PLATFORM.into(),
        app_version: env!("CARGO_PKG_VERSION").into(),
    })
}

/// After signing in: everything this device recorded recently, and every
/// shared setting, uploads again (the server ignores what it already has).
pub(super) fn reset_for_account(conn: &Connection) -> rusqlite::Result<()> {
    for t in db::OWNED_TABLES {
        conn.execute(
            &format!(
                "UPDATE {t} SET synced_version = 0 WHERE device_id = {} AND day >= date('now', 'localtime', '-35 days')",
                db::OWN_DEVICE
            ),
            [],
        )?;
    }
    // Untouched built-in profiles (the oldest clock) are the same everywhere.
    for t in db::SHARED_TABLES {
        conn.execute(
            &format!("UPDATE {t} SET synced_version = 0 WHERE hlc NOT LIKE '0:0:%'"),
            [],
        )?;
    }
    for t in ["applications", "websites"] {
        conn.execute(&format!("UPDATE {t} SET cat_synced = 0"), [])?;
    }
    conn.execute("DELETE FROM sync_tombstones", [])?;
    for k in ["sync_cursor", "device_record_synced", "sync_last"] {
        db::set_setting(conn, k, "")?;
    }
    Ok(())
}

pub(super) fn finish_sign_in(
    handle: &SyncHandle,
    conn: &Connection,
    server: &str,
    email: &str,
    name: &str,
    refresh_token: String,
    key: AccountKey,
) -> Result<(), String> {
    vault::save(
        &handle.data_dir,
        &Secrets {
            refresh_token: refresh_token.clone(),
            account_key: key.clone(),
        },
    )
    .map_err(|e| format!("Couldn't store the sign-in securely: {e}"))?;
    if let Ok(mut s) = handle.secrets.lock() {
        *s = Some(Secrets {
            refresh_token,
            account_key: key,
        });
    }
    let e = |e: rusqlite::Error| e.to_string();
    reset_for_account(conn).map_err(e)?;
    db::set_setting(conn, "sync_server", server).map_err(e)?;
    db::set_setting(conn, "sync_email", email).map_err(e)?;
    db::set_setting(conn, device::NAME_KEY, name.trim()).map_err(e)?;
    db::set_setting(conn, "sync_enabled", "1").map_err(e)?;
    handle.set(|s| {
        s.state = "idle".into();
        s.last_error = None;
    });
    handle.wake();
    Ok(())
}

/// Whether an `http://` address stays on this computer or the home network
/// (127.x, localhost, 10.x, 172.16–31.x, 192.168.x), where a self-hosted test
/// server can run without a certificate. Everything else needs https.
pub(super) fn local_http(url: &str) -> bool {
    let Some(rest) = url.strip_prefix("http://") else {
        return false;
    };
    let host = rest.split(['/', ':']).next().unwrap_or("");
    if host == "localhost" {
        return true;
    }
    match host.parse::<std::net::Ipv4Addr>() {
        Ok(ip) => ip.is_loopback() || ip.is_private(),
        Err(_) => false,
    }
}

pub(super) fn check_server(server: &str) -> Result<String, String> {
    let s = server.trim().trim_end_matches('/').to_string();
    if !(s.starts_with("https://") || local_http(&s)) {
        return Err(
            "The server address must start with https:// (http is only allowed for this computer              or your home network, e.g. http://192.168.1.20:8787)"
                .into(),
        );
    }
    Ok(s)
}

pub(super) fn friendly(e: ClientError) -> String {
    match e.status() {
        Some(401) => "Wrong email or password".into(),
        _ => e.to_string(),
    }
}

/// Creates an account. Returns the recovery key to show the user once.
pub fn sign_up(
    handle: &SyncHandle,
    conn: &Connection,
    server: &str,
    email: &str,
    password: &str,
    name: &str,
    kdf: KdfParams,
) -> Result<String, String> {
    if password.chars().count() < 10 {
        return Err("Use a password of at least 10 characters".into());
    }
    let server = check_server(server)?;
    let device = new_device(conn).map_err(|e| e.to_string())?;
    let mut c = Client::new(&server);
    let (session, key) = client::signup(&mut c, email, password, kdf, device).map_err(friendly)?;
    if let Ok(mut a) = handle.access.lock() {
        *a = Some(session.access_token);
    }
    let rk = recovery::format(&key);
    finish_sign_in(
        handle,
        conn,
        &server,
        email,
        name,
        session.refresh_token,
        key,
    )?;
    Ok(rk)
}

/// Signs this device in to an existing account.
pub fn sign_in(
    handle: &SyncHandle,
    conn: &Connection,
    server: &str,
    email: &str,
    password: &str,
    name: &str,
) -> Result<(), String> {
    let server = check_server(server)?;
    let device = new_device(conn).map_err(|e| e.to_string())?;
    let mut c = Client::new(&server);
    let (session, key) = client::signin(&mut c, email, password, device).map_err(friendly)?;
    if let Ok(mut a) = handle.access.lock() {
        *a = Some(session.access_token);
    }
    finish_sign_in(
        handle,
        conn,
        &server,
        email,
        name,
        session.refresh_token,
        key,
    )
}

/// Signs out: forgets the account on this device and removes other devices'
/// data from it. This device's own tracking and history stay.
pub fn sign_out(handle: &SyncHandle, conn: &Connection) -> Result<(), String> {
    let _running = handle.running.lock().unwrap_or_else(|e| e.into_inner());
    // Best effort: tell the server this device is gone.
    let me = device::id(conn).unwrap_or_default();
    let _ = call(handle, conn, |c| c.remove_device(&me));
    vault::clear(&handle.data_dir);
    if let Ok(mut s) = handle.secrets.lock() {
        *s = None;
    }
    if let Ok(mut a) = handle.access.lock() {
        *a = None;
    }
    let e = |e: rusqlite::Error| e.to_string();
    db::set_setting(conn, "sync_applying", "1").map_err(e)?;
    for t in db::OWNED_TABLES {
        conn.execute(
            &format!("DELETE FROM {t} WHERE device_id IS NOT {}", db::OWN_DEVICE),
            [],
        )
        .map_err(e)?;
    }
    conn.execute(
        &format!("DELETE FROM devices WHERE id IS NOT {}", db::OWN_DEVICE),
        [],
    )
    .map_err(e)?;
    db::set_setting(conn, "sync_applying", "0").map_err(e)?;
    for k in [
        "sync_enabled",
        "sync_email",
        "sync_cursor",
        "sync_last",
        "device_record_synced",
    ] {
        db::set_setting(conn, k, "").map_err(e)?;
    }
    handle.set(|s| {
        s.state = "off".into();
        s.last_error = None;
    });
    refresh_status(handle, conn);
    Ok(())
}

pub fn set_enabled(handle: &SyncHandle, conn: &Connection, on: bool) -> Result<(), String> {
    db::set_setting(conn, "sync_enabled", if on { "1" } else { "0" }).map_err(|e| e.to_string())?;
    if on {
        handle.wake();
    }
    refresh_status(handle, conn);
    Ok(())
}

// ------------------------------------------------------- cloud data (#67)

/// Deletes usage history (all devices' rows, or one device's) recorded before
/// `until` (`YYYY-MM-DD HH:MM:SS`) from this device's database.
pub(super) fn purge_local(
    conn: &Connection,
    until: &str,
    device: Option<&str>,
) -> rusqlite::Result<usize> {
    if db::parse_time(until).is_none() {
        return Ok(0);
    }
    let mut n = 0;
    for t in db::OWNED_TABLES {
        n += conn.execute(
            &format!("DELETE FROM {t} WHERE start_time < ?1 AND (?2 IS NULL OR device_id = ?2)"),
            params![until, device],
        )?;
    }
    Ok(n)
}

pub(super) fn account_key(handle: &SyncHandle) -> Result<AccountKey, String> {
    handle
        .secrets
        .lock()
        .ok()
        .and_then(|s| s.as_ref().map(|s| s.account_key.clone()))
        .ok_or_else(|| "Sign in first".to_string())
}

/// Deletes synced history from the server and from every device: everything
/// (`before` = None) or what was recorded before a day, for all devices or
/// one. Returns how many records the server removed.
pub fn delete_history(
    handle: &SyncHandle,
    conn: &Connection,
    before: Option<&str>,
    device: Option<&str>,
) -> Result<u64, String> {
    let key = account_key(handle)?;
    let before_day = match before {
        Some(d) => Some(chrono::NaiveDate::parse_from_str(d, db::DAY_FMT).map_err(|_| "Bad date")?),
        None => None,
    };
    let now = now();
    let until = before_day
        .map(|d| db::fmt_time(d.and_time(chrono::NaiveTime::MIN)))
        .unwrap_or_else(|| db::fmt_time(now));
    // The server works in whole days: "everything" means up to and including today.
    let server_before = before_day
        .unwrap_or(now.date() + chrono::Duration::days(1))
        .format(db::DAY_FMT)
        .to_string();
    let me = device::id(conn).map_err(|e| e.to_string())?;
    let hlc = format!("{}:0:{me}", chrono::Utc::now().timestamp_millis());
    let purge = Envelope::seal(
        &key,
        &focustrack_sync_proto::new_id(),
        kind::PURGE,
        &me,
        &today(),
        1,
        Some(hlc),
        false,
        &json!({ "until": until, "device": device }),
    );
    // Tell the other devices first, then clear the server, then this device.
    call(handle, conn, |c| c.push(std::slice::from_ref(&purge))).map_err(|e| e.to_string())?;
    let deleted = call(handle, conn, |c| c.delete_data(&server_before, device))
        .map_err(|e| e.to_string())?
        .deleted;
    db::set_setting(conn, "sync_applying", "1").map_err(|e| e.to_string())?;
    let local = purge_local(conn, &until, device);
    db::set_setting(conn, "sync_applying", "0").map_err(|e| e.to_string())?;
    local.map_err(|e| e.to_string())?;
    Ok(deleted)
}

/// Deletes the account and all its cloud data, then signs this device out
/// (its own local history stays). Needs the password again.
pub fn delete_account(
    handle: &SyncHandle,
    conn: &Connection,
    password: &str,
) -> Result<(), String> {
    let email = setting(conn, "sync_email").ok_or("Sign in first")?;
    // Make sure we hold a fresh access token, so a 401 below means "wrong password".
    call(handle, conn, |c| c.account()).map_err(|e| e.to_string())?;
    let mut c = client_for(conn).map_err(|e| e.to_string())?;
    c.set_access_token(handle.access.lock().ok().and_then(|a| a.clone()));
    let params = client::checked_params(&c, &email).map_err(|e| e.to_string())?;
    let master =
        focustrack_sync_proto::crypto::MasterKey::derive(password, &params.salt, &params.kdf)
            .map_err(|e| e.to_string())?;
    match c.delete_account(&master.auth_key()) {
        Ok(_) => {}
        Err(e) if e.status() == Some(401) => return Err("Wrong password".into()),
        Err(e) => return Err(e.to_string()),
    }
    sign_out(handle, conn)
}

/// Days of history the server keeps (None = forever).
pub fn retention(handle: &SyncHandle, conn: &Connection) -> Result<Option<u32>, String> {
    call(handle, conn, |c| c.account())
        .map(|a| a.retention_days)
        .map_err(|e| e.to_string())
}

pub fn set_retention(
    handle: &SyncHandle,
    conn: &Connection,
    days: Option<u32>,
) -> Result<Option<u32>, String> {
    call(handle, conn, |c| c.set_retention(days))
        .map(|a| a.retention_days)
        .map_err(|e| e.to_string())
}

/// Downloads everything stored in the account, decrypts it and writes it as
/// JSON to `path`. Returns how many records were written.
pub fn export(handle: &SyncHandle, conn: &Connection, path: &Path) -> Result<usize, String> {
    let key = account_key(handle)?;
    let mut since = 0;
    let mut records = Vec::new();
    loop {
        let page = call(handle, conn, |c| c.pull_all(since, BATCH)).map_err(|e| e.to_string())?;
        for env in page.records {
            let body: Value = env.open(&key).unwrap_or(Value::Null);
            records.push(json!({
                "id": env.id, "kind": env.kind, "device": env.device, "day": env.day,
                "version": env.version, "deleted": env.deleted, "data": body,
            }));
        }
        since = page.cursor;
        if !page.more {
            break;
        }
    }
    let doc = json!({
        "app": "FocusTrack",
        "exported": db::fmt_time(now()),
        "account": setting(conn, "sync_email"),
        "records": records,
    });
    let text = serde_json::to_string_pretty(&doc).map_err(|e| e.to_string())?;
    std::fs::write(path, text).map_err(|e| format!("Couldn't write {}: {e}", path.display()))?;
    Ok(records.len())
}
