//! Windows (or Android) notifications. Every background loop sends them, so
//! they live here instead of in any one feature's module.

pub fn send(app: &tauri::AppHandle, title: &str, body: &str) {
    use tauri_plugin_notification::NotificationExt;
    if let Err(e) = app.notification().builder().title(title).body(body).show() {
        crate::applog!("[notify] notification failed: {e}");
    }
}
