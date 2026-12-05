//! The focus thread: once a second it moves focus and study sessions along,
//! follows sessions shared with other devices, keeps Focus first and schedules
//! up to date, and drives what shows their timers (the pop-up and Windows'
//! media card). The rules themselves live in `focus`; this module only runs
//! them and connects them to the notifications and windows.

use crate::clock::now;
use crate::state::Shared;
use crate::{db, focus, notify};
use rusqlite::Connection;
use std::path::PathBuf;
use std::sync::atomic::Ordering;
use std::sync::Arc;
use std::thread;

/// A blocked app was opened during Focus first: its LeetCode problem opens in
/// the browser, if solving to unlock is on.
#[cfg(desktop)]
fn app_unlock(app: &tauri::AppHandle, conn: &Connection, shared: &Shared) {
    let wanted = shared.unlock_wanted.lock().ok().and_then(|mut w| w.take());
    let Some((key, name)) = wanted else {
        return;
    };
    if !focus::can_unlock(shared, now()) {
        return;
    }
    let u = crate::challenges::Unlock {
        kind: "app".into(),
        key,
        name: name.clone(),
    };
    let Ok(c) = crate::challenges::start_unlock(conn, u, now()) else {
        return;
    };
    use tauri_plugin_opener::OpenerExt;
    let _ = app.opener().open_url(&c.url, None::<&str>);
    notify::send(
        app,
        &format!("Solve \"{}\" to open {name}", c.title),
        &format!(
            "You have {} minutes. Accepted on LeetCode opens {name} for {} minutes.",
            crate::challenges::UNLOCK_LIMIT_MINS,
            crate::challenges::UNLOCK_OPEN_MINS
        ),
    );
}

/// "Bedtime is on until 07:00", once each time a schedule starts blocking (#31).
fn schedule_notice(app: &tauri::AppHandle, conn: &Connection, shared: &Shared) {
    if !shared.notifications_enabled.load(Ordering::SeqCst) || focus::status(shared).is_some() {
        return;
    }
    let Ok(Some(a)) = crate::schedules::active(conn, now()) else {
        return;
    };
    if db::mark_notified(conn, &format!("schedule:{}", a.id), &a.until).unwrap_or(false) {
        notify::send(
            app,
            &format!("{} is on", a.name),
            &format!(
                "{} blocks distracting apps and sites until {}.",
                a.profile_name,
                a.until.get(11..16).unwrap_or("")
            ),
        );
    }
}

/// The morning reminder (once a day, on this device) and "you earned it"
/// (once a day, on one device).
fn focus_first_notices(
    app: &tauri::AppHandle,
    conn: &Connection,
    shared: &Shared,
    st: &crate::focusfirst::Status,
) {
    if !st.applies_today || st.skipped_today || !shared.notifications_enabled.load(Ordering::SeqCst)
    {
        return;
    }
    let Ok(day) = crate::clock::limit_day(conn, now()) else {
        return;
    };
    let left = crate::focusfirst::fmt_left(st.target_secs - st.productive_secs);
    if st.blocking {
        if db::mark_notified(conn, "focusfirst:start", &day).unwrap_or(false) {
            notify::send(
                app,
                "Focus first",
                &format!(
                    "Do {left} of productive work first. Distracting apps and sites open after that{}.",
                    st.profile_name
                        .as_deref()
                        .map(|p| format!(" ({p})"))
                        .unwrap_or_default()
                ),
            );
        }
    } else if st.productive_secs >= st.target_secs
        && db::mark_notified_everywhere(conn, "focusfirst:earned", "focusfirst:earned", &day)
            .unwrap_or(false)
    {
        notify::send(
            app,
            "You earned it",
            "Your productive time for today is done. Distracting apps and sites are open again.",
        );
    }
}

/// Timers the pop-up follows (see [`crate::popup::Follow`]). A session is one
/// timer for all its rounds and breaks, so hiding the pop-up lasts until the
/// session ends.
fn popup_timers(conn: &Connection, shared: &Shared) -> Vec<String> {
    let mut keys = Vec::new();
    if focus::status(shared).is_some() {
        keys.push("focus".to_string());
    }
    if let Some(c) = crate::challenges::running_here(conn) {
        keys.push(format!("challenge:{}", c.id));
    }
    keys
}

pub fn spawn(app: tauri::AppHandle, db_path: PathBuf, shared: Arc<Shared>) {
    thread::Builder::new()
        .name("focustrack-focus".into())
        .spawn(move || {
            let conn = match db::open(&db_path) {
                Ok(c) => c,
                Err(e) => {
                    crate::applog!("[focus] cannot open database: {e}");
                    return;
                }
            };
            match focus::resume(&conn, &shared, now()) {
                Ok(Some((title, body))) => {
                    if shared.notifications_enabled.load(Ordering::SeqCst) {
                        notify::send(&app, &title, &body);
                    }
                }
                Ok(None) => {}
                Err(e) => crate::applog!("[focus] could not resume the session: {e}"),
            }
            let mut ticks: u64 = 0;
            let mut popup = crate::popup::Follow::default();
            let mut card = crate::mediacard::Card::new(
                db_path
                    .parent()
                    .map(|p| p.to_path_buf())
                    .unwrap_or_default(),
            );
            loop {
                if shared.shutdown.load(Ordering::SeqCst) {
                    break;
                }
                ticks += 1;
                if shared.show_requested.swap(false, Ordering::SeqCst) {
                    use tauri::Manager;
                    if let Some(w) = app.get_webview_window("main") {
                        #[cfg(desktop)]
                        let _ = w.unminimize();
                        let _ = w.show();
                        let _ = w.set_focus();
                    }
                }
                if ticks % 10 == 1 {
                    match focus::refresh_focus_first(&conn, &shared, now()) {
                        Ok((st, _)) => {
                            card.set_focus_first(Some(st.clone()));
                            schedule_notice(&app, &conn, &shared);
                            focus_first_notices(&app, &conn, &shared, &st)
                        }
                        Err(e) => crate::applog!("[focus] Focus first check failed: {e}"),
                    }
                }
                if ticks.is_multiple_of(3) {
                    match focus::follow_runs(&conn, &shared, now()) {
                        Ok(Some((title, body))) => {
                            if shared.notifications_enabled.load(Ordering::SeqCst) {
                                notify::send(&app, &title, &body);
                            }
                        }
                        Ok(None) => {}
                        Err(e) => crate::applog!("[focus] following shared sessions failed: {e}"),
                    }
                }
                #[cfg(desktop)]
                app_unlock(&app, &conn, &shared);
                match focus::tick(&conn, &shared, now(), ticks.is_multiple_of(15)) {
                    Ok(Some((title, body))) => {
                        if shared.notifications_enabled.load(Ordering::SeqCst) {
                            notify::send(&app, &title, &body);
                        }
                    }
                    Ok(None) => {}
                    Err(e) => crate::applog!("[focus] tick failed: {e}"),
                }
                if let Some(change) = popup.update(popup_timers(&conn, &shared)) {
                    crate::popup::apply(&app, change);
                }
                card.update(&app, &conn, &shared);
                thread::sleep(std::time::Duration::from_secs(1));
            }
        })
        .expect("failed to spawn focus thread");
}
