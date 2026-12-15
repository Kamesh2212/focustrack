//! Reads which app was in the foreground, and when, from the phone's
//! operating system (Android `UsageStatsManager`, which needs the user to grant
//! "Usage access" in system settings). FocusTrack turns these events into
//! usage sessions in its own database.
//!
//! On other platforms the plugin does nothing and reports no access.

use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use tauri::plugin::{Builder, TauriPlugin};
use tauri::{Manager, Runtime};

/// Android `UsageEvents.Event` types FocusTrack uses.
pub mod kind {
    pub const ACTIVITY_RESUMED: i32 = 1;
    pub const ACTIVITY_PAUSED: i32 = 2;
    pub const SCREEN_INTERACTIVE: i32 = 15;
    pub const SCREEN_NON_INTERACTIVE: i32 = 16;
    pub const KEYGUARD_SHOWN: i32 = 17;
    pub const KEYGUARD_HIDDEN: i32 = 18;
}

#[derive(Debug, Clone, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct UsageEvent {
    /// App package, e.g. `com.google.android.youtube`.
    pub package: String,
    /// See [`kind`].
    pub kind: i32,
    /// Milliseconds since the Unix epoch.
    pub time: i64,
}

#[derive(Debug, Clone, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UsageEvents {
    pub events: Vec<UsageEvent>,
    /// Human-readable app names by package.
    pub labels: HashMap<String, String>,
    /// Home-screen launchers (time on the home screen isn't app use).
    #[serde(default)]
    pub home: Vec<String>,
}

#[cfg(target_os = "android")]
#[derive(Deserialize)]
struct Granted {
    granted: bool,
}

/// FocusTrack's app blocker on the phone (#69).
#[derive(Debug, Clone, Copy, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BlockingStatus {
    /// Switched on in Settings > Accessibility.
    pub enabled: bool,
    /// Actually running: Android stops it when it kills FocusTrack (on Xiaomi,
    /// swiping FocusTrack away in Recents) and leaves the switch on.
    #[serde(default)]
    pub running: bool,
    /// FocusTrack may restart it itself (WRITE_SECURE_SETTINGS, granted over USB).
    #[serde(default)]
    pub can_repair: bool,
    /// A Xiaomi / Redmi / POCO phone: needs Autostart and no battery restrictions.
    #[serde(default)]
    pub xiaomi: bool,
    /// The user's switch: keep FocusTrack out of Recents while blocking is on (#155).
    #[serde(default)]
    pub hide_recents: bool,
}

#[cfg(target_os = "android")]
#[derive(Deserialize)]
struct Running {
    running: bool,
}

/// Website blocking on the phone (#84).
#[derive(Debug, Clone, Copy, Default, Deserialize, Serialize)]
pub struct SiteBlocking {
    /// The user turned it on (and gave Android's VPN permission).
    pub enabled: bool,
    /// Its VPN is running right now.
    #[serde(default)]
    pub running: bool,
}

/// Blocking on the phone that was on and was switched off outside FocusTrack.
#[derive(Debug, Clone, Default, Deserialize, Serialize)]
pub struct Protection {
    /// `"apps"`, `"usage"` and/or `"sites"`.
    pub off: Vec<String>,
    /// Whether the user wants to be warned about it.
    pub reminders: bool,
}

/// Heights of the system bars (status bar, navigation bar) in CSS pixels.
#[derive(Debug, Clone, Copy, Default, Deserialize, Serialize)]
pub struct Insets {
    pub top: f64,
    pub bottom: f64,
}

pub struct Usage<R: Runtime> {
    #[cfg(target_os = "android")]
    handle: tauri::plugin::PluginHandle<R>,
    #[cfg(not(target_os = "android"))]
    _r: std::marker::PhantomData<fn() -> R>,
}

impl<R: Runtime> Usage<R> {
    /// Whether the user has granted usage access.
    pub fn has_access(&self) -> Result<bool, String> {
        #[cfg(target_os = "android")]
        return self
            .handle
            .run_mobile_plugin::<Granted>("hasAccess", serde_json::json!({}))
            .map(|g| g.granted)
            .map_err(|e| e.to_string());
        #[cfg(not(target_os = "android"))]
        Ok(false)
    }

    /// Opens the system screen where the user grants usage access.
    pub fn open_access_settings(&self) -> Result<(), String> {
        #[cfg(target_os = "android")]
        return self
            .handle
            .run_mobile_plugin::<serde_json::Value>("openAccessSettings", serde_json::json!({}))
            .map(|_| ())
            .map_err(|e| e.to_string());
        #[cfg(not(target_os = "android"))]
        Err("Usage access is only needed on phones".into())
    }

    /// Whether FocusTrack's app blocker (an accessibility service) is on.
    pub fn blocking_enabled(&self) -> Result<bool, String> {
        self.blocking_status().map(|s| s.enabled)
    }

    /// The app blocker: switched on, running, can FocusTrack restart it.
    pub fn blocking_status(&self) -> Result<BlockingStatus, String> {
        #[cfg(target_os = "android")]
        return self
            .handle
            .run_mobile_plugin::<BlockingStatus>("blockingStatus", serde_json::json!({}))
            .map_err(|e| e.to_string());
        #[cfg(not(target_os = "android"))]
        Ok(BlockingStatus::default())
    }

    /// Restarts a blocker Android stopped (only where FocusTrack may). Returns
    /// whether it runs now.
    pub fn repair_blocking(&self) -> Result<bool, String> {
        #[cfg(target_os = "android")]
        return self
            .handle
            .run_mobile_plugin::<Running>("repairBlocking", serde_json::json!({}))
            .map(|r| r.running)
            .map_err(|e| e.to_string());
        #[cfg(not(target_os = "android"))]
        Ok(false)
    }

    /// Opens the system screen where the user turns the blocker on or off.
    pub fn open_blocking_settings(&self) -> Result<(), String> {
        #[cfg(target_os = "android")]
        return self
            .handle
            .run_mobile_plugin::<serde_json::Value>("openBlockingSettings", serde_json::json!({}))
            .map(|_| ())
            .map_err(|e| e.to_string());
        #[cfg(not(target_os = "android"))]
        Err("App blocking settings are only on phones".into())
    }

    /// Keeps FocusTrack out of Recents while blocking is on, or not (#155).
    pub fn set_hide_recents(&self, on: bool) -> Result<(), String> {
        #[cfg(target_os = "android")]
        return self
            .handle
            .run_mobile_plugin::<serde_json::Value>(
                "setHideRecents",
                serde_json::json!({ "on": on }),
            )
            .map(|_| ())
            .map_err(|e| e.to_string());
        #[cfg(not(target_os = "android"))]
        {
            let _ = on;
            Ok(())
        }
    }

    /// Opens where Autostart is allowed (Xiaomi), else the App info page.
    pub fn open_autostart(&self) -> Result<(), String> {
        #[cfg(target_os = "android")]
        return self
            .handle
            .run_mobile_plugin::<serde_json::Value>("openAutostart", serde_json::json!({}))
            .map(|_| ())
            .map_err(|e| e.to_string());
        #[cfg(not(target_os = "android"))]
        Err("Autostart is only on phones".into())
    }

    /// Blocking switched off behind FocusTrack's back.
    pub fn protection(&self) -> Result<Protection, String> {
        #[cfg(target_os = "android")]
        return self
            .handle
            .run_mobile_plugin::<Protection>("protectionStatus", serde_json::json!({}))
            .map_err(|e| e.to_string());
        #[cfg(not(target_os = "android"))]
        Ok(Protection::default())
    }

    /// Turns the "protection is off" warnings on or off (kept on the phone).
    pub fn set_protection_reminders(&self, on: bool) -> Result<(), String> {
        #[cfg(target_os = "android")]
        return self
            .handle
            .run_mobile_plugin::<serde_json::Value>(
                "setProtectionReminders",
                serde_json::json!({ "on": on }),
            )
            .map(|_| ())
            .map_err(|e| e.to_string());
        #[cfg(not(target_os = "android"))]
        {
            let _ = on;
            Ok(())
        }
    }

    /// Website blocking on the phone: turned on, and running.
    pub fn site_blocking(&self) -> Result<SiteBlocking, String> {
        #[cfg(target_os = "android")]
        return self
            .handle
            .run_mobile_plugin::<SiteBlocking>("siteBlockingStatus", serde_json::json!({}))
            .map_err(|e| e.to_string());
        #[cfg(not(target_os = "android"))]
        Ok(SiteBlocking::default())
    }

    /// Turns website blocking on or off. Turning it on may show Android's VPN
    /// permission dialog; returns whether it's on afterwards.
    pub fn set_site_blocking(&self, on: bool) -> Result<bool, String> {
        #[cfg(target_os = "android")]
        {
            if on {
                return self
                    .handle
                    .run_mobile_plugin::<SiteBlocking>("enableSiteBlocking", serde_json::json!({}))
                    .map(|s| s.enabled)
                    .map_err(|e| e.to_string());
            }
            return self
                .handle
                .run_mobile_plugin::<serde_json::Value>(
                    "disableSiteBlocking",
                    serde_json::json!({}),
                )
                .map(|_| false)
                .map_err(|e| e.to_string());
        }
        #[cfg(not(target_os = "android"))]
        {
            let _ = on;
            Err("Website blocking with a VPN is only on phones".into())
        }
    }

    /// Moves a written export into the phone's Downloads folder (its own
    /// folder can't be opened by file managers). Returns where the file is.
    pub fn publish_download(&self, path: &str) -> Result<String, String> {
        #[cfg(target_os = "android")]
        return self
            .handle
            .run_mobile_plugin::<serde_json::Value>(
                "publishDownload",
                serde_json::json!({ "path": path }),
            )
            .map(|v| v["path"].as_str().unwrap_or(path).to_string())
            .map_err(|e| e.to_string());
        #[cfg(not(target_os = "android"))]
        Ok(path.to_string())
    }

    /// Opens FocusTrack's App info page (to allow restricted settings).
    pub fn open_app_info(&self) -> Result<(), String> {
        #[cfg(target_os = "android")]
        return self
            .handle
            .run_mobile_plugin::<serde_json::Value>("openAppInfo", serde_json::json!({}))
            .map(|_| ())
            .map_err(|e| e.to_string());
        #[cfg(not(target_os = "android"))]
        Err("App info is only on phones".into())
    }

    /// Downloads the APK at `url`, checks it (same app and signer, newer) and
    /// opens Android's installer (#156). `progress` gets `{ "percent": n }`.
    /// Blocks until the installer opens.
    pub fn install_update(
        &self,
        url: &str,
        progress: &tauri::ipc::Channel<serde_json::Value>,
    ) -> Result<(), String> {
        #[cfg(target_os = "android")]
        return self
            .handle
            .run_mobile_plugin::<serde_json::Value>(
                "installUpdate",
                serde_json::json!({ "url": url, "onProgress": progress }),
            )
            .map(|_| ())
            .map_err(|e| e.to_string());
        #[cfg(not(target_os = "android"))]
        {
            let _ = (url, progress);
            Err("Only phones install an APK".into())
        }
    }

    /// Tells the background job where the app's data lives and schedules it
    /// (about every 15 minutes, while the app is closed too).
    pub fn enable_background(&self, data_dir: &str) -> Result<(), String> {
        #[cfg(target_os = "android")]
        return self
            .handle
            .run_mobile_plugin::<serde_json::Value>(
                "enableBackground",
                serde_json::json!({ "dataDir": data_dir }),
            )
            .map(|_| ())
            .map_err(|e| e.to_string());
        #[cfg(not(target_os = "android"))]
        {
            let _ = data_dir;
            Ok(())
        }
    }

    /// System bar sizes, so the UI can keep clear of them (the WebView doesn't
    /// report them to CSS when the app is drawn edge to edge).
    pub fn insets(&self) -> Result<Insets, String> {
        #[cfg(target_os = "android")]
        return self
            .handle
            .run_mobile_plugin::<Insets>("insets", serde_json::json!({}))
            .map_err(|e| e.to_string());
        #[cfg(not(target_os = "android"))]
        Ok(Insets::default())
    }

    /// Foreground and screen events between two times (Unix milliseconds).
    pub fn events(&self, since_ms: i64, until_ms: i64) -> Result<UsageEvents, String> {
        #[cfg(target_os = "android")]
        return self
            .handle
            .run_mobile_plugin::<UsageEvents>(
                "events",
                serde_json::json!({ "since": since_ms, "until": until_ms }),
            )
            .map_err(|e| e.to_string());
        #[cfg(not(target_os = "android"))]
        {
            let _ = (since_ms, until_ms);
            Ok(UsageEvents::default())
        }
    }
}

pub trait UsageExt<R: Runtime> {
    fn usage(&self) -> &Usage<R>;
}

impl<R: Runtime, T: Manager<R>> UsageExt<R> for T {
    fn usage(&self) -> &Usage<R> {
        self.state::<Usage<R>>().inner()
    }
}

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("focustrack-usage")
        .setup(|app, _api| {
            #[cfg(target_os = "android")]
            let usage = Usage {
                handle: _api.register_android_plugin("com.focustrack.usage", "UsagePlugin")?,
            };
            #[cfg(not(target_os = "android"))]
            let usage = Usage::<R> {
                _r: std::marker::PhantomData,
            };
            app.manage(usage);
            Ok(())
        })
        .build()
}
