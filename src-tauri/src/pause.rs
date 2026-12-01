//! The pause window (#32, see `mindful.rs`): when a distracting app comes to
//! the front, a small always-on-top window asks "Do you really want to open
//! it?" after a short breathing pause. Desktop only: websites get the
//! extension's pause page, and phones the block screen in pause mode.
//!
//! This thread also records urges the blocker reports (it has no database).

use crate::mindful::{self, Urge};
use crate::tracker::Shared;
use crate::{db, platform};
use chrono::{Duration, Local, NaiveDateTime};
use serde::Serialize;
use std::collections::HashSet;
use std::path::PathBuf;
use std::sync::atomic::Ordering;
use std::sync::Arc;
use std::thread;
use std::time::Instant;

pub const LABEL: &str = "pause";
/// Settings and the list of distracting apps are read again this often.
const REFRESH_SECS: u64 = 15;
/// A pause nobody answers (the window was closed some other way) is dropped.
const GIVE_UP_SECS: u64 = 180;

/// The pause on screen right now.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PauseRequest {
    /// Exe name, lowercase.
    pub key: String,
    pub name: String,
    pub secs: u32,
    pub allow_mins: u32,
    /// Urges so far today (before this one).
    pub today: i64,
    #[serde(skip)]
    pub pid: u32,
    #[serde(skip)]
    pub shown: Option<Instant>,
}

/// For the extension: the sites that get a pause, or None when it's off.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PauseSites {
    pub sites: Vec<String>,
    pub secs: u32,
    pub allow_mins: u32,
}

fn now() -> NaiveDateTime {
    Local::now().naive_local()
}

/// Records urges the blocker queued.
fn drain_urges(conn: &rusqlite::Connection, shared: &Shared) {
    let queued: Vec<Urge> = shared
        .urge_queue
        .lock()
        .map(|mut q| std::mem::take(&mut *q))
        .unwrap_or_default();
    for u in queued {
        if let Err(e) = mindful::record(conn, &u, now()) {
            eprintln!("[pause] could not record an urge: {e}");
        }
    }
}

fn urges_today(conn: &rusqlite::Connection) -> i64 {
    let day = crate::limits::limit_day(conn, now()).unwrap_or_default();
    conn.query_row("SELECT COUNT(*) FROM urges WHERE day = ?1", [day], |r| {
        r.get(0)
    })
    .unwrap_or(0)
}

/// Whether the blocker will close this app anyway (then it needs no pause).
fn blocked_anyway(shared: &Shared, exe: &str, path: &str) -> bool {
    let Ok(blocks) = shared.app_blocks.lock().map(|b| b.clone()) else {
        return false;
    };
    let p = crate::blocker::ProcInfo {
        exe: exe.to_string(),
        path: Some(path.to_ascii_lowercase()),
        original: None,
    };
    crate::blocker::reason_for(&blocks, &p, true, now()).is_some()
}

#[cfg(desktop)]
fn open_window(app: &tauri::AppHandle) {
    use tauri::{Manager, WebviewUrl, WebviewWindowBuilder};
    if let Some(w) = app.get_webview_window(LABEL) {
        let _ = w.show();
        let _ = w.set_focus();
        return;
    }
    let built = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App("index.html#pause".into()))
        .title("Pause — FocusTrack")
        .inner_size(440.0, 420.0)
        .resizable(false)
        .maximizable(false)
        .minimizable(false)
        .decorations(false)
        .always_on_top(true)
        .center()
        .focused(true)
        .build();
    if let Err(e) = built {
        eprintln!("[pause] could not open the pause window: {e}");
    }
}

#[cfg(mobile)]
fn open_window(_app: &tauri::AppHandle) {}

pub fn close_window(app: &tauri::AppHandle) {
    use tauri::Manager;
    if let Some(w) = app.get_webview_window(LABEL) {
        let _ = w.destroy();
    }
}

/// The answer from the pause window: open the app for a while, or put it away.
pub fn answer(
    app: &tauri::AppHandle,
    conn: &rusqlite::Connection,
    shared: &Shared,
    open: bool,
) -> rusqlite::Result<()> {
    let req = shared.pause.lock().ok().and_then(|mut p| p.take());
    close_window(app);
    let Some(req) = req else {
        return Ok(());
    };
    if open {
        if let Ok(mut a) = shared.pause_allowed.lock() {
            a.insert(
                req.key.clone(),
                now() + Duration::minutes(req.allow_mins as i64),
            );
        }
    } else {
        platform::minimize_windows(req.pid);
    }
    mindful::record(
        conn,
        &Urge {
            kind: "app".into(),
            key: req.key,
            name: req.name,
            outcome: if open { "opened" } else { "resisted" }.into(),
            at: None,
        },
        now(),
    )?;
    Ok(())
}

pub fn spawn(app: tauri::AppHandle, db_path: PathBuf, shared: Arc<Shared>) {
    thread::Builder::new()
        .name("focustrack-pause".into())
        .spawn(move || {
            use tauri::Manager;
            let conn = match db::open(&db_path) {
                Ok(c) => c,
                Err(e) => {
                    eprintln!("[pause] cannot open database: {e}");
                    return;
                }
            };
            let own = std::env::current_exe()
                .ok()
                .and_then(|p| {
                    p.file_name()
                        .map(|n| n.to_string_lossy().to_ascii_lowercase())
                })
                .unwrap_or_default();
            let mut cfg = mindful::PauseConfig::default();
            let mut apps: HashSet<String> = HashSet::new();
            let mut refreshed: Option<Instant> = None;
            // Only switching to an app gets a pause, not staying in it.
            let mut last_fg = String::new();
            loop {
                if shared.shutdown.load(Ordering::SeqCst) {
                    break;
                }
                thread::sleep(std::time::Duration::from_secs(1));
                drain_urges(&conn, &shared);
                if refreshed.is_none_or(|t| t.elapsed().as_secs() >= REFRESH_SECS) {
                    refreshed = Some(Instant::now());
                    cfg = mindful::load(&conn).unwrap_or_default();
                    let (a, sites) = mindful::targets(&conn).unwrap_or_default();
                    apps = a.into_iter().collect();
                    if let Ok(mut s) = shared.pause_sites.lock() {
                        *s = cfg.enabled.then_some(PauseSites {
                            sites,
                            secs: cfg.secs,
                            allow_mins: cfg.allow_mins,
                        });
                    }
                }
                if !cfg.enabled {
                    continue;
                }
                // A pause is on screen: wait for the answer.
                let waiting = shared
                    .pause
                    .lock()
                    .ok()
                    .and_then(|p| p.as_ref().map(|r| r.shown));
                if let Some(shown) = waiting {
                    let gone = app.get_webview_window(LABEL).is_none();
                    if gone || shown.is_some_and(|t| t.elapsed().as_secs() > GIVE_UP_SECS) {
                        if let Ok(mut p) = shared.pause.lock() {
                            *p = None;
                        }
                        close_window(&app);
                    }
                    continue;
                }
                let (Some(pid), Some(fg)) =
                    (platform::foreground_pid(), platform::foreground_app())
                else {
                    continue;
                };
                let exe = fg.exe_name.to_ascii_lowercase();
                let switched = exe != last_fg;
                last_fg = exe.clone();
                if !switched || exe == own || !apps.contains(&exe) {
                    continue;
                }
                let at = now();
                let allowed = shared
                    .pause_allowed
                    .lock()
                    .ok()
                    .and_then(|a| a.get(&exe).copied())
                    .is_some_and(|until| until > at);
                if allowed || blocked_anyway(&shared, &exe, &fg.exe_path) {
                    continue;
                }
                let name: String = conn
                    .query_row(
                        "SELECT display_name FROM applications WHERE lower(exe_name) = ?1",
                        [&exe],
                        |r| r.get(0),
                    )
                    .unwrap_or_else(|_| platform::pretty_exe_name(&exe));
                if let Ok(mut p) = shared.pause.lock() {
                    *p = Some(PauseRequest {
                        key: exe,
                        name,
                        secs: cfg.secs,
                        allow_mins: cfg.allow_mins,
                        today: urges_today(&conn),
                        pid,
                        shown: Some(Instant::now()),
                    });
                }
                open_window(&app);
            }
        })
        .expect("failed to spawn pause thread");
}
