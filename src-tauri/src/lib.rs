//! FocusTrack: tray-resident screen time tracker on Windows, and the
//! companion app on Android (same database, analytics, sync and screens).

// `let out = rows.collect(); out` is deliberate: in edition 2021 returning the
// iterator directly keeps the prepared statement borrowed past its lifetime.
#![allow(clippy::let_and_return)]
// Phones don't use the Windows tracker, blocker, tray or browser API.
#![cfg_attr(mobile, allow(dead_code, unused_mut, unused_imports, unused_variables))]

mod account;
mod admin;
mod analytics;
mod applog;
mod blocker;
mod browser;
mod categories;
mod challenges;
mod clock;
mod cmd_error;
mod commands;
mod crash;
mod db;
mod device;
mod focus;
mod focus_session;
mod focus_worker;
mod focusfirst;
mod goals;
mod hosts;
mod identity;
mod insights;
mod installed;
mod limits;
mod limits_worker;
mod mediacard;
mod mindful;
mod notes;
mod notify;
mod pairing;
mod pause;
mod pause_log;
mod phone;
mod platform;
mod popup;
mod profile;
mod profiles;
mod progress;
mod quotes;
mod schedules;
mod shared_store;
mod state;
mod study;
mod sync;
mod timers;
mod tracker;
mod update;

use std::path::PathBuf;
use std::sync::atomic::Ordering;
use std::sync::{Arc, Mutex};
#[cfg(desktop)]
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
#[cfg(desktop)]
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager, WindowEvent};

pub struct AppState {
    pub db: Mutex<rusqlite::Connection>,
    pub shared: Arc<crate::state::Shared>,
    pub data_dir: PathBuf,
    pub sync: Arc<sync::SyncHandle>,
}

/// Tray "Pause/Resume tracking" item, kept so its label follows the setting.
#[cfg(desktop)]
pub struct TrayPause(pub MenuItem<tauri::Wry>);

fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        #[cfg(desktop)]
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

/// Lets the tracker close its open session before the process exits.
pub(crate) fn quit(app: &AppHandle) {
    prepare_exit(app);
    app.exit(0);
}

/// Everything a clean exit does before the process ends (also before an update
/// installs): stop tracking, close the open session, clear the hosts file.
pub(crate) fn prepare_exit(app: &AppHandle) {
    let state = app.state::<AppState>();
    // A clean exit: not "closed during a session" next time (#10).
    if let Ok(conn) = state.db.lock() {
        let _ = db::set_setting(&conn, "clean_exit", "1");
    }
    let shared = state.shared.clone();
    shared.shutdown.store(true, Ordering::SeqCst);
    // Don't leave sites blocked in the hosts file after FocusTrack stops (#9).
    if platform::is_elevated() {
        let _ = hosts::apply(&[]);
    }
    for _ in 0..30 {
        if shared.stopped.load(Ordering::SeqCst) {
            break;
        }
        std::thread::sleep(std::time::Duration::from_millis(100));
    }
}

#[cfg(desktop)]
fn build_tray(app: &tauri::App, paused: bool) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, "open", "Open FocusTrack", true, None::<&str>)?;
    let pause = MenuItem::with_id(
        app,
        "pause",
        if paused {
            "Resume tracking"
        } else {
            "Pause tracking (limits still apply)"
        },
        true,
        None::<&str>,
    )?;
    let sep = PredefinedMenuItem::separator(app)?;
    let quit_item = MenuItem::with_id(app, "quit", "Quit FocusTrack", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open, &pause, &sep, &quit_item])?;
    app.manage(TrayPause(pause));

    let mut builder = TrayIconBuilder::with_id("main")
        .tooltip("FocusTrack")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "open" => show_main(app),
            "pause" => {
                let paused = app.state::<AppState>().shared.paused.load(Ordering::SeqCst);
                if let Err(e) = commands::apply_paused(app, !paused) {
                    crate::applog!("[tray] pause toggle failed: {e}");
                }
            }
            // During a focus session or Focus first, quitting takes a deliberate
            // step in the window (#10); otherwise it quits right away.
            "quit" => {
                if commands::quit_guard(app).is_some() {
                    show_main(app);
                    use tauri::Emitter;
                    let _ = app.emit_to("main", "ft-quit-request", ());
                } else {
                    quit(app);
                }
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_main(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    builder.build(app)?;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // `focustrack.exe --clear-hosts` (run as administrator by the uninstaller or
    // the Settings button): remove FocusTrack's blocked sites from the hosts file.
    // `focustrack.exe --media-card <data folder>`: shows the timers in Windows'
    // media card for a FocusTrack that runs as administrator.
    #[cfg(windows)]
    {
        let args: Vec<String> = std::env::args().collect();
        if let Some(i) = args.iter().position(|a| a == "--media-card") {
            let dir = args
                .get(i + 1)
                .map(std::path::PathBuf::from)
                .unwrap_or_default();
            std::process::exit(mediacard::helper::run(dir));
        }
    }
    #[cfg(desktop)]
    if std::env::args().any(|a| a == "--clear-hosts") {
        std::process::exit(if hosts::apply(&[]).is_ok() { 0 } else { 1 });
    }
    // Administrator mode is on but this copy isn't elevated (e.g. opened from
    // the Start menu): hand over to the administrator copy. This must happen
    // before the single-instance check below: otherwise this copy holds it, the
    // administrator copy thinks FocusTrack is already open and quits, and
    // nothing opens at all.
    #[cfg(desktop)]
    if profile::name().is_none() && admin::hand_over_if_needed() {
        std::process::exit(0);
    }
    let mut builder = tauri::Builder::default();
    // A second launch just focuses the running instance (no double tracking).
    // Development profiles run side by side as separate devices instead.
    #[cfg(desktop)]
    {
        if profile::name().is_none() {
            builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
                show_main(app)
            }));
        }
        builder = builder.plugin(tauri_plugin_updater::Builder::new().build());
        builder = builder.plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec!["--minimized"]),
        ));
    }
    builder
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_focustrack_usage::init())
        .setup(|app| {
            let data_dir = profile::data_dir(app.path().app_data_dir()?);
            std::fs::create_dir_all(&data_dir)?;
            // From here on, an unexpected error is written to crash.log before FocusTrack ends.
            crash::install(data_dir.clone());
            // What the background loops report goes to focustrack.log too.
            applog::init(&data_dir);
            let db_path = data_dir.join("focustrack.db");

            let conn = db::open(&db_path)?;
            let settings = db::load_settings(&conn)?;
            let shared = Arc::new(crate::state::Shared::new(
                settings.paused,
                settings.idle_threshold_secs,
            ));
            shared
                .website_tracking
                .store(settings.website_tracking, Ordering::SeqCst);
            shared
                .notifications_enabled
                .store(settings.notifications_enabled, Ordering::SeqCst);
            quotes::set_enabled(db::get_setting(&conn, "show_quotes")?.as_deref() != Some("0"));
            shared.system_site_blocking.store(
                db::get_setting(&conn, "system_site_blocking")?.as_deref() != Some("0"),
                Ordering::SeqCst,
            );
            shared
                .break_reminder_mins
                .store(settings.break_reminder_mins, Ordering::SeqCst);
            // On Windows the tracker watches the foreground window and the
            // browser extension reports websites; phones import usage from the
            // OS instead (see the usage plugin).
            #[cfg(desktop)]
            {
                tracker::spawn(db_path.clone(), shared.clone());
                browser::spawn_server(shared.clone(), db_path.clone());
            }
            // A session was running and FocusTrack didn't quit cleanly (Task
            // Manager, a crash): record it (#10). Phones close apps all the time.
            #[cfg(desktop)]
            if focus::note_unclean_exit(&conn, chrono::Local::now().naive_local())? {
                crate::notify::send(
                    app.handle(),
                    "FocusTrack was closed during a focus session",
                    "It's noted under Focus. The session carries on where it was.",
                );
            }
            focus_worker::spawn(app.handle().clone(), db_path.clone(), shared.clone());
            #[cfg(desktop)]
            blocker::spawn(app.handle().clone(), shared.clone());
            // The pause before distracting apps, and the urge log (#32).
            #[cfg(desktop)]
            pause::spawn(app.handle().clone(), db_path.clone(), shared.clone());
            // Administrator mode: bring an older start-up task up to date, or say
            // why this copy runs without administrator rights.
            #[cfg(desktop)]
            if profile::name().is_none() {
                let handle = app.handle().clone();
                std::thread::spawn(move || {
                    admin::upgrade_task();
                    if admin::held_back() {
                        crate::notify::send(
                            &handle,
                            "FocusTrack started without administrator rights",
                            "Windows didn't start it as administrator (its start-up task is from an older version). Open Profile → Settings → Administrator mode and choose Repair.",
                        );
                    }
                });
            }
            limits_worker::spawn(app.handle().clone(), db_path.clone(), shared.clone());
            let sync = sync::SyncHandle::new(data_dir.clone());
            sync::refresh_status(&sync, &conn);
            #[cfg(mobile)]
            phone::spawn(app.handle().clone(), db_path.clone(), sync.clone());
            sync::spawn(sync.clone(), db_path, shared.clone());

            app.manage(AppState {
                db: Mutex::new(conn),
                shared,
                data_dir,
                sync,
            });
            #[cfg(desktop)]
            build_tray(app, settings.paused)?;
            if let (Some(name), Some(w)) = (profile::name(), app.get_webview_window("main")) {
                let _ = w.set_title(&format!("FocusTrack — {name}"));
            }

            // Launched at Windows sign-in: stay in the tray.
            if !std::env::args().any(|a| a == "--minimized") {
                show_main(app.handle());
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            // Closing the window keeps tracking running in the tray. The sign-in
            // window really closes (Alt+F4 included): reopening starts it fresh.
            if window.label() == account::LABEL {
                return;
            }
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_dashboard,
            commands::get_live_status,
            commands::get_apps,
            commands::get_devices,
            commands::get_categories,
            commands::set_app_category,
            commands::rename_app,
            commands::get_report,
            commands::get_monthly,
            commands::get_schedules,
            commands::get_progress,
            commands::set_week_goal,
            commands::get_pause,
            commands::set_pause,
            commands::pause_status,
            commands::pause_answer,
            commands::get_urges,
            commands::set_schedules,
            commands::get_history,
            commands::export_csv,
            commands::get_settings,
            commands::set_paused,
            commands::set_idle_threshold,
            commands::set_autostart,
            commands::set_theme,
            commands::delete_all_data,
            commands::delete_data_older_than,
            commands::set_notifications_enabled,
            commands::set_media_card,
            commands::set_show_quotes,
            commands::set_system_site_blocking,
            commands::clear_site_blocks,
            commands::get_focus_first,
            commands::set_focus_first,
            commands::skip_focus_first,
            commands::set_break_reminder,
            commands::set_website_tracking,
            commands::send_test_notification,
            commands::get_websites,
            commands::get_app_sites,
            commands::set_website_category,
            commands::get_browser_status,
            commands::get_limits,
            commands::set_limit,
            commands::delete_limit,
            commands::check_limit_lock,
            commands::get_installed_apps,
            commands::ensure_app,
            commands::start_focus,
            commands::stop_focus,
            commands::get_focus,
            commands::get_goals,
            commands::set_goal,
            commands::delete_goal,
            commands::get_insights,
            commands::set_overrides_per_day,
            commands::set_goal_reminder,
            commands::set_dashboard_layout,
            commands::override_limit,
            commands::preview_profile,
            commands::request_stop_focus,
            commands::pause_focus,
            commands::unpause_focus,
            commands::get_challenges,
            commands::get_running_challenge,
            commands::find_problems,
            commands::add_problem,
            commands::remove_problem,
            commands::swap_challenge,
            commands::get_unlock,
            commands::set_unlock,
            commands::start_challenge,
            commands::finish_challenge,
            commands::get_study,
            commands::save_study_subject,
            commands::save_study_task,
            commands::save_study_entry,
            commands::delete_study_item,
            commands::get_profiles,
            commands::save_profile,
            commands::delete_profile,
            commands::toggle_goal,
            commands::get_notebooks,
            commands::get_notes,
            commands::create_note,
            commands::update_note,
            commands::delete_note,
            commands::get_resources,
            commands::add_resource,
            commands::delete_resource,
            commands::open_url,
            commands::log_ui_error,
            commands::get_study_time,
            commands::get_admin_mode,
            commands::show_main_window,
            commands::show_mini_timer,
            commands::show_account_window,
            commands::close_account_window,
            commands::enable_admin_mode,
            commands::disable_admin_mode,
            commands::sync_status,
            commands::sync_sign_up,
            commands::sync_sign_in,
            commands::sync_sign_out,
            commands::sync_now,
            commands::sync_set_enabled,
            commands::sync_devices,
            commands::sync_remove_device,
            commands::sync_rename_device,
            commands::get_platform,
            commands::sync_delete_history,
            commands::sync_delete_account,
            commands::sync_retention,
            commands::sync_set_retention,
            commands::sync_export,
            commands::sync_device_control,
            commands::get_insets,
            commands::phone_usage_access,
            commands::open_usage_access,
            commands::phone_blocking,
            commands::open_phone_blocking,
            commands::open_app_info,
            commands::open_autostart,
            commands::set_phone_hide_recents,
            commands::phone_site_blocking,
            commands::phone_protection,
            commands::set_phone_protection_reminders,
            commands::check_update,
            commands::install_update,
            commands::pairing_status,
            commands::start_pairing,
            commands::unpair_browser,
            commands::quit_status,
            commands::request_quit,
            commands::confirm_quit,
            commands::get_focus_events,
            commands::debug_verify_update,
            commands::phone_blocking_status,
            commands::repair_phone_blocking,
            commands::ensure_phone_notifications,
            commands::set_phone_site_blocking,
            commands::import_phone_usage,
        ])
        .run(tauri::generate_context!())
        .expect("error while running FocusTrack");
}
