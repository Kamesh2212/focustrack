fn main() {
    // The window and tray icon are embedded by `tauri::generate_context!`; without these a cached
    // build keeps the old icon when only an image changes (the 2.1.1 taskbar showed the old logo).
    println!("cargo:rerun-if-changed=icons");
    println!("cargo:rerun-if-changed=tauri.conf.json");
    tauri_build::build()
}
