//! Multi-device sync engine (#61, design `docs/SYNC-DESIGN.md`).
//!
//! Off until the user signs in. Then, on its own thread, about once a minute
//! (or right away when asked) it:
//!
//! 1. pushes this device's changed rows as encrypted records and marks them
//!    synced only once the server acknowledges them;
//! 2. pulls other devices' records since the last cursor and applies them to
//!    the same local tables, tagged with their device ID.
//!
//! Tracking never waits for sync, and nothing is lost while offline: rows
//! simply stay pending until a push succeeds.

use crate::db;
use crate::device;
use chrono::{Local, NaiveDateTime};
use focustrack_sync_proto::api::{DeviceInfo, NewDevice};
use focustrack_sync_proto::client::{self, Client, ClientError};
use focustrack_sync_proto::crypto::{AccountKey, KdfParams};
use focustrack_sync_proto::{hlc, kind, recovery, Envelope};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};

const SYNC_EVERY: Duration = Duration::from_secs(60);
/// While a focus session runs on several devices, so ending it reaches the others quickly (#71).
const FOCUS_RUN_SYNC_EVERY: Duration = Duration::from_secs(15);
const BATCH: usize = 500;
/// Detailed history a new device downloads (design D7).
const FIRST_SYNC_DAYS: u32 = 35;

mod account;
mod devices;
mod kinds;
mod pull;
mod push;
mod secrets;
#[cfg(test)]
mod tests;

pub use account::*;
pub use devices::*;
use kinds::{row_kind, ROW_KINDS};
use pull::*;
use push::*;
pub use secrets::*;

// ------------------------------------------------------------------- status

#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS), ts(export))]
pub struct SyncStatus {
    pub signed_in: bool,
    pub enabled: bool,
    pub email: Option<String>,
    pub server: Option<String>,
    pub device_id: String,
    pub device_name: String,
    /// `off` | `idle` | `syncing` | `error` | `signed_out`
    pub state: String,
    pub last_sync: Option<String>,
    pub last_error: Option<String>,
    /// This device's changes not yet uploaded.
    pub pending: i64,
    /// Other devices this one has data from.
    pub other_devices: i64,
}

pub struct SyncHandle {
    data_dir: PathBuf,
    status: Mutex<SyncStatus>,
    secrets: Mutex<Option<Secrets>>,
    access: Mutex<Option<String>>,
    wake: AtomicBool,
    /// Held while a sync runs, so sign-in/out never overlap with one.
    running: Mutex<()>,
}

impl SyncHandle {
    pub fn new(data_dir: PathBuf) -> Arc<SyncHandle> {
        let secrets = vault::load(&data_dir);
        Arc::new(SyncHandle {
            data_dir,
            status: Mutex::new(SyncStatus::default()),
            secrets: Mutex::new(secrets),
            access: Mutex::new(None),
            wake: AtomicBool::new(true),
            running: Mutex::new(()),
        })
    }

    pub fn status(&self) -> SyncStatus {
        self.status.lock().map(|s| s.clone()).unwrap_or_default()
    }

    /// Ask the engine to sync now (after a sign-in, a settings change, a button press).
    pub fn wake(&self) {
        self.wake.store(true, Ordering::SeqCst);
    }

    fn set(&self, f: impl FnOnce(&mut SyncStatus)) {
        if let Ok(mut s) = self.status.lock() {
            f(&mut s);
        }
    }

    fn signed_in(&self) -> bool {
        self.secrets.lock().map(|s| s.is_some()).unwrap_or(false)
    }
}

// ----------------------------------------------------------------- settings

fn setting(conn: &Connection, key: &str) -> Option<String> {
    db::get_setting(conn, key)
        .ok()
        .flatten()
        .filter(|v| !v.is_empty())
}

fn now() -> NaiveDateTime {
    Local::now().naive_local()
}

fn today() -> String {
    now().format(db::DAY_FMT).to_string()
}

/// Refreshes the status shown in Settings from the database.
pub fn refresh_status(handle: &SyncHandle, conn: &Connection) {
    let enabled = setting(conn, "sync_enabled").as_deref() == Some("1");
    let signed_in = handle.signed_in();
    let pending = pending_count(conn).unwrap_or(0);
    let others = conn
        .query_row(
            &format!(
                "SELECT COUNT(*) FROM devices WHERE id != {}",
                db::OWN_DEVICE
            ),
            [],
            |r| r.get(0),
        )
        .unwrap_or(0);
    let dev = device::id(conn).unwrap_or_default();
    let name = device::name(conn);
    let email = setting(conn, "sync_email");
    let server = setting(conn, "sync_server");
    let last_sync = setting(conn, "sync_last");
    handle.set(|s| {
        s.signed_in = signed_in;
        s.enabled = enabled;
        s.email = email;
        s.server = server;
        s.device_id = dev;
        s.device_name = name;
        s.pending = pending;
        s.other_devices = others;
        s.last_sync = last_sync;
        if !(signed_in && enabled) {
            // A removed device keeps showing why it stopped.
            if s.state != "signed_out" {
                s.state = "off".into();
            }
        } else if s.state.is_empty() || s.state == "off" {
            s.state = "idle".into();
        }
    });
}

fn pending_count(conn: &Connection) -> rusqlite::Result<i64> {
    let mut n = 0i64;
    for t in db::OWNED_TABLES {
        n += conn.query_row(
            &format!(
                "SELECT COUNT(*) FROM {t} WHERE device_id = {} AND version > synced_version",
                db::OWN_DEVICE
            ),
            [],
            |r| r.get::<_, i64>(0),
        )?;
    }
    for t in db::SHARED_TABLES {
        n += conn.query_row(
            &format!("SELECT COUNT(*) FROM {t} WHERE version > synced_version"),
            [],
            |r| r.get::<_, i64>(0),
        )?;
    }
    n += conn.query_row(
        "SELECT COUNT(*) FROM sync_tombstones WHERE synced = 0",
        [],
        |r| r.get::<_, i64>(0),
    )?;
    Ok(n)
}

// ------------------------------------------------------------------- engine

#[derive(Debug)]
pub enum SyncError {
    NotSignedIn,
    /// The server no longer accepts this device (removed, or account deleted).
    Revoked,
    Client(ClientError),
    Db(rusqlite::Error),
}

impl std::fmt::Display for SyncError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            SyncError::NotSignedIn => write!(f, "Not signed in"),
            SyncError::Revoked => write!(
                f,
                "This device was signed out: it was removed from your account, or the account was deleted. Sign in again to keep syncing."
            ),
            SyncError::Client(e) => write!(f, "{e}"),
            SyncError::Db(e) => write!(f, "database error: {e}"),
        }
    }
}

impl From<rusqlite::Error> for SyncError {
    fn from(e: rusqlite::Error) -> Self {
        SyncError::Db(e)
    }
}

impl From<ClientError> for SyncError {
    fn from(e: ClientError) -> Self {
        SyncError::Client(e)
    }
}

fn client_for(conn: &Connection) -> Result<Client, SyncError> {
    let server = setting(conn, "sync_server").ok_or(SyncError::NotSignedIn)?;
    Ok(Client::new(&server))
}

/// Calls the server with a valid access token, refreshing it once if needed.
fn call<T>(
    handle: &SyncHandle,
    conn: &Connection,
    f: impl Fn(&Client) -> client::Result<T>,
) -> Result<T, SyncError> {
    let mut c = client_for(conn)?;
    let cached = handle.access.lock().ok().and_then(|a| a.clone());
    if let Some(token) = cached {
        c.set_access_token(Some(token));
        match f(&c) {
            Err(e) if e.status() == Some(401) => {}
            other => return other.map_err(SyncError::from),
        }
    }
    let refresh = handle
        .secrets
        .lock()
        .ok()
        .and_then(|s| s.as_ref().map(|s| s.refresh_token.clone()))
        .ok_or(SyncError::NotSignedIn)?;
    let token = match c.refresh(&focustrack_sync_proto::api::RefreshRequest {
        device_id: device::id(conn)?,
        refresh_token: refresh,
    }) {
        Ok(t) => t.access_token,
        Err(e) if e.status() == Some(401) => return Err(SyncError::Revoked),
        Err(e) => return Err(e.into()),
    };
    if let Ok(mut a) = handle.access.lock() {
        *a = Some(token.clone());
    }
    c.set_access_token(Some(token));
    match f(&c) {
        Err(e) if e.status() == Some(401) => Err(SyncError::Revoked),
        other => other.map_err(SyncError::from),
    }
}

/// One full sync: push everything pending, then pull everything new.
pub fn sync_once(handle: &SyncHandle, conn: &mut Connection) -> Result<(), SyncError> {
    let _running = handle.running.lock().unwrap_or_else(|e| e.into_inner());
    let key = handle
        .secrets
        .lock()
        .ok()
        .and_then(|s| s.as_ref().map(|s| s.account_key.clone()))
        .ok_or(SyncError::NotSignedIn)?;

    // Push until nothing is pending (each batch is small; stop if no progress).
    for _ in 0..1000 {
        let batch = collect_pending(conn, &key, BATCH)?;
        if batch.is_empty() {
            break;
        }
        let envs: Vec<Envelope> = batch.iter().map(|o| o.env.clone()).collect();
        let res = call(handle, conn, |c| c.push(&envs))?;
        let mut acked: HashMap<String, i64> =
            res.acked.into_iter().map(|a| (a.id, a.version)).collect();
        if !res.rejected.is_empty() {
            crate::applog!(
                "[sync] server refused {} record(s): {}",
                res.rejected.len(),
                res.rejected[0].reason
            );
            // They won't succeed unchanged; don't retry them forever.
            for r in res.rejected {
                if let Some(o) = batch.iter().find(|o| o.env.id == r.id) {
                    acked.insert(r.id, o.env.version);
                }
            }
        }
        let tx = conn.transaction()?;
        mark_synced(&tx, &batch, &acked)?;
        tx.commit()?;
        if acked.is_empty() {
            break;
        }
    }

    // Pull until the server says there's no more.
    let first = setting(conn, "sync_cursor").is_none();
    let mut cursor: i64 = setting(conn, "sync_cursor")
        .and_then(|v| v.parse().ok())
        .unwrap_or(0);
    let mut unreadable = 0;
    for _ in 0..10_000 {
        let since = cursor;
        let res = call(handle, conn, |c| {
            c.pull(since, BATCH, first.then_some(FIRST_SYNC_DAYS))
        })?;
        let tx = conn.transaction()?;
        let (_, bad) = apply(&tx, &key, &res.records)?;
        unreadable += bad;
        db::set_setting(&tx, "sync_cursor", &res.cursor.to_string())?;
        tx.commit()?;
        cursor = res.cursor;
        if !res.more {
            break;
        }
    }
    db::set_setting(conn, "sync_last", &db::fmt_time(now()))?;
    if unreadable > 0 {
        handle.set(|s| {
            s.last_error = Some(format!(
                "{unreadable} record(s) couldn't be decrypted. Another device may be using a different account key."
            ))
        });
    }
    Ok(())
}

pub fn spawn(handle: Arc<SyncHandle>, db_path: PathBuf, shared: Arc<crate::state::Shared>) {
    thread::Builder::new()
        .name("focustrack-sync".into())
        .spawn(move || {
            let mut conn = match db::open(&db_path) {
                Ok(c) => c,
                Err(e) => {
                    crate::applog!("[sync] cannot open database: {e}");
                    return;
                }
            };
            let mut last = Instant::now() - SYNC_EVERY;
            let mut backoff = Duration::ZERO;
            loop {
                if shared.shutdown.load(Ordering::SeqCst) {
                    break;
                }
                let woken = handle.wake.swap(false, Ordering::SeqCst);
                let every = if focus_run_active(&conn) {
                    FOCUS_RUN_SYNC_EVERY
                } else {
                    SYNC_EVERY
                };
                let due = last.elapsed() >= every.max(backoff);
                let enabled = setting(&conn, "sync_enabled").as_deref() == Some("1");
                if enabled && handle.signed_in() && (woken || due) {
                    handle.set(|s| s.state = "syncing".into());
                    let result = sync_once(&handle, &mut conn);
                    last = Instant::now();
                    // A remote control may have paused or resumed tracking here.
                    let paused = setting(&conn, "paused").as_deref() == Some("1");
                    if shared.paused.swap(paused, Ordering::SeqCst) != paused {
                        crate::applog!(
                            "[sync] tracking {} by another device",
                            if paused { "paused" } else { "resumed" }
                        );
                    }
                    let _ = db::set_setting(
                        &conn,
                        "sync_error",
                        &match &result {
                            Ok(()) | Err(SyncError::Revoked) => String::new(),
                            Err(e) => e.to_string().chars().take(160).collect(),
                        },
                    );
                    match result {
                        Ok(()) => {
                            backoff = Duration::ZERO;
                            handle.set(|s| {
                                s.state = "idle".into();
                                if s.last_error
                                    .as_deref()
                                    .is_some_and(|e| !e.contains("decrypted"))
                                {
                                    s.last_error = None;
                                }
                            });
                        }
                        Err(SyncError::Revoked) => {
                            handle.set(|s| {
                                s.state = "signed_out".into();
                                s.last_error = Some(SyncError::Revoked.to_string());
                            });
                            let _ = db::set_setting(&conn, "sync_enabled", "0");
                        }
                        Err(e) => {
                            // Offline or server trouble: try again later, more slowly.
                            backoff = (backoff * 2).clamp(SYNC_EVERY, Duration::from_secs(15 * 60));
                            handle.set(|s| {
                                s.state = "error".into();
                                s.last_error = Some(e.to_string());
                            });
                        }
                    }
                }
                refresh_status(&handle, &conn);
                thread::sleep(Duration::from_secs(1));
            }
        })
        .expect("failed to spawn sync thread");
}
