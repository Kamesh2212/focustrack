//! The sign-in window (#125): signing in or creating a sync account happens in
//! a small window of its own, opened from Settings. Desktop only: phones keep
//! the form inline in Settings.

pub const LABEL: &str = "account";

/// Opens the sign-in window, or shows and focuses it when it's already open.
#[cfg(desktop)]
pub fn open_window(app: &tauri::AppHandle) {
    use tauri::{Manager, WebviewUrl, WebviewWindowBuilder};
    if let Some(w) = app.get_webview_window(LABEL) {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
        return;
    }
    let built = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App("index.html#account".into()))
        .title("Sign in — FocusTrack")
        .inner_size(460.0, 640.0)
        .resizable(false)
        .maximizable(false)
        .decorations(false)
        .center()
        .focused(true)
        .build();
    if let Err(e) = built {
        crate::applog!("[account] could not open the sign-in window: {e}");
    }
}

#[cfg(mobile)]
pub fn open_window(_app: &tauri::AppHandle) {}

#[cfg(desktop)]
pub fn close_window(app: &tauri::AppHandle) {
    use tauri::Manager;
    if let Some(w) = app.get_webview_window(LABEL) {
        let _ = w.destroy();
    }
}

#[cfg(mobile)]
pub fn close_window(_app: &tauri::AppHandle) {}
