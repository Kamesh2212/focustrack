//! The limits thread: every 15 seconds it applies usage limits and sends the
//! reminders that are due (limits, goals, breaks, the weekly review, timed
//! challenges whose time is up), and notices when the system clock moves.

use crate::clock::now;
use crate::limits;
use crate::state::Shared;
use crate::{db, notify};
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::Ordering;
use std::sync::Arc;
use std::thread;

/// How often limits are checked.
const CHECK_EVERY: std::time::Duration = std::time::Duration::from_secs(15);

pub fn spawn(app: tauri::AppHandle, db_path: PathBuf, shared: Arc<Shared>) {
    thread::Builder::new()
        .name("focustrack-limits".into())
        .spawn(move || {
            let conn = match db::open(&db_path) {
                Ok(c) => c,
                Err(e) => {
                    crate::applog!("[limits] cannot open database: {e}");
                    return;
                }
            };
            let mut first_reached = HashMap::new();
            let mut day = String::new();
            let mut watch = crate::clock::Watch::default();
            let mut told_unpaired = false;
            loop {
                if shared.shutdown.load(Ordering::SeqCst) {
                    break;
                }
                // #16: an extension from before pairing stops working until it's
                // paired; say so once per run instead of leaving it silent.
                if !told_unpaired && shared.unpaired_seen.lock().is_ok_and(|s| s.is_some()) {
                    told_unpaired = true;
                    notify::send(
                        &app,
                        "Pair your browser with FocusTrack",
                        "The browser extension now needs pairing (once) to track and block websites. Open Profile \u{2192} Settings \u{2192} Website tracking \u{2192} Pair a browser.",
                    );
                }
                // #107: a timed challenge whose time is up.
                for c in crate::challenges::expire(&conn, now()).unwrap_or_default() {
                    if shared.notifications_enabled.load(Ordering::SeqCst) {
                        notify::send(
                            &app,
                            "Time's up",
                            &format!("{} minutes on \"{}\" are over.", c.limit_mins, c.title),
                        );
                    }
                }
                // #34: the week in review, Sunday evening (once, on one device).
                if shared.notifications_enabled.load(Ordering::SeqCst) {
                    if let Ok(Some((title, body))) = crate::progress::weekly_notice(&conn, now()) {
                        notify::send(&app, &title, &body);
                    }
                }
                if let Some(secs) = watch.observe(chrono::Utc::now(), crate::platform::uptime_ms())
                {
                    crate::applog!("[limits] system clock moved by {secs} s");
                    if let Err(e) = crate::clock::record(&conn, now(), secs) {
                        crate::applog!("[limits] could not record the clock change: {e}");
                    }
                }
                match crate::clock::limit_day(&conn, now()) {
                    Ok(d) if d != day => {
                        day = d;
                        first_reached.clear();
                    }
                    _ => {}
                }
                if let Err(e) = limits::check(&conn, &app, &shared, &mut first_reached) {
                    crate::applog!("[limits] check failed: {e}");
                }
                thread::sleep(CHECK_EVERY);
            }
        })
        .expect("failed to spawn limits thread");
}
