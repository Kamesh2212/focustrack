//! In-app updates (#20).
//!
//! Every release publishes `latest.json` next to its installers. On computers
//! Tauri's updater reads it, downloads the installer, checks its signature
//! against the public key built into the app (`tauri.conf.json`), and runs it:
//! FocusTrack closes cleanly first and opens again afterwards. A download that
//! wasn't signed with FocusTrack's release key is refused.
//!
//! Phones read the same file and offer the new APK; Android asks the user to
//! confirm the install (apps from outside the Play Store can't update silently).

use serde::Serialize;

/// The newest (non-pre-release) GitHub release's update manifest.
pub const ENDPOINT: &str =
    "https://github.com/Kamesh2212/focustrack/releases/latest/download/latest.json";

/// An update that's available.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS), ts(export))]
pub struct UpdateInfo {
    /// The version running now.
    pub current: String,
    /// The new version.
    pub version: String,
    /// Release notes (short), if the manifest has them.
    pub notes: Option<String>,
    /// Phones: where to download the new APK. Computers install in the app.
    pub download_url: Option<String>,
}

/// `FOCUSTRACK_UPDATE_URL` points the check at another manifest (testing). The
/// signature check still applies, so this can't install anything unsigned.
fn endpoint() -> String {
    std::env::var("FOCUSTRACK_UPDATE_URL")
        .ok()
        .filter(|u| !u.is_empty())
        .unwrap_or_else(|| ENDPOINT.to_string())
}

/// `1.2.10` > `1.2.9`; pre-release suffixes (`-beta`) sort before the release.
fn parse(v: &str) -> Option<(u64, u64, u64, bool)> {
    let v = v.trim().trim_start_matches('v');
    let (core, pre) = match v.split_once('-') {
        Some((c, _)) => (c, true),
        None => (v, false),
    };
    let mut it = core.split('.').map(|p| p.parse::<u64>().ok());
    let (a, b, c) = (it.next()??, it.next()??, it.next()??);
    if it.next().is_some() {
        return None;
    }
    Some((a, b, c, !pre))
}

/// Whether `latest` is newer than `current`.
pub fn newer(latest: &str, current: &str) -> bool {
    match (parse(latest), parse(current)) {
        (Some(l), Some(c)) => l > c,
        _ => false,
    }
}

/// Reads a phone's entry from a manifest: (version, notes, APK url).
fn phone_entry(
    manifest: &serde_json::Value,
    target: &str,
) -> Option<(String, Option<String>, String)> {
    let version = manifest.get("version")?.as_str()?.to_string();
    let notes = manifest
        .get("notes")
        .and_then(|n| n.as_str())
        .map(str::to_string);
    let url = manifest
        .get("platforms")?
        .get(target)?
        .get("url")?
        .as_str()?
        .to_string();
    url.starts_with("https://").then_some((version, notes, url))
}

/// Phones: the update offered by the manifest, if newer. Blocking (network).
#[cfg_attr(not(mobile), allow(dead_code))]
pub fn check_phone(current: &str) -> Result<Option<UpdateInfo>, String> {
    let manifest: serde_json::Value = match ureq::get(&endpoint())
        .timeout(std::time::Duration::from_secs(20))
        .call()
    {
        Ok(r) => r,
        // The newest release has no update information (older releases): nothing to offer.
        Err(ureq::Error::Status(404, _)) => return Ok(None),
        Err(e) => return Err(format!("Couldn't check for updates: {e}")),
    }
    .into_json()
    .map_err(|e| format!("Couldn't read the update information: {e}"))?;
    let target = if cfg!(target_arch = "aarch64") {
        "android-aarch64"
    } else {
        "android-x86_64"
    };
    Ok(phone_entry(&manifest, target)
        .filter(|(v, _, _)| newer(v, current))
        .map(|(version, notes, url)| UpdateInfo {
            current: current.to_string(),
            version,
            notes,
            download_url: Some(url),
        }))
}

/// Phones: the APK to install, from what the check found.
#[cfg_attr(not(mobile), allow(dead_code))]
pub fn apk_url(found: Option<UpdateInfo>) -> Result<String, String> {
    found
        .and_then(|u| u.download_url)
        .ok_or_else(|| "No newer version to install".to_string())
}

#[cfg(desktop)]
fn updater(app: &tauri::AppHandle) -> Result<tauri_plugin_updater::Updater, String> {
    use tauri_plugin_updater::UpdaterExt;
    let url = tauri::Url::parse(&endpoint()).map_err(|e| e.to_string())?;
    let handle = app.clone();
    app.updater_builder()
        .endpoints(vec![url])
        .map_err(|e| e.to_string())?
        // Close cleanly (session saved, hosts file cleared) before the installer runs.
        .on_before_exit(move || crate::prepare_exit(&handle))
        .build()
        .map_err(|e| e.to_string())
}

/// Computers: the update available, checked with Tauri's updater.
#[cfg(desktop)]
pub async fn check_desktop(app: &tauri::AppHandle) -> Result<Option<UpdateInfo>, String> {
    let update = match updater(app)?.check().await {
        Ok(u) => u,
        // The newest release has no update information (older releases): nothing to offer.
        Err(tauri_plugin_updater::Error::ReleaseNotFound) => None,
        Err(e) => return Err(format!("Couldn't check for updates: {e}")),
    };
    Ok(update.map(|u| UpdateInfo {
        current: u.current_version.clone(),
        version: u.version.clone(),
        notes: u.body.clone(),
        download_url: None,
    }))
}

/// Computers: downloads the update, checks its signature, closes FocusTrack and
/// runs the installer, which opens FocusTrack again. Doesn't return on success.
#[cfg(desktop)]
pub async fn install_desktop(app: &tauri::AppHandle) -> Result<(), String> {
    let update = updater(app)?
        .check()
        .await
        .map_err(|e| format!("Couldn't check for updates: {e}"))?
        .ok_or("FocusTrack is up to date")?;
    update
        .download_and_install(|_, _| {}, || {})
        .await
        .map_err(|e| format!("Couldn't install the update: {e}"))
}

/// Development builds only: downloads the update and checks its signature,
/// without installing it. Returns the size. Used to test the signing chain.
#[cfg(all(desktop, debug_assertions))]
pub async fn verify_download(app: &tauri::AppHandle) -> Result<usize, String> {
    let update = updater(app)?
        .check()
        .await
        .map_err(|e| format!("check: {e}"))?
        .ok_or("no update")?;
    update
        .download(|_, _| {}, || {})
        .await
        .map(|b| b.len())
        .map_err(|e| format!("download: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn versions_compare_by_number() {
        assert!(newer("1.3.0", "1.2.3"));
        assert!(newer("1.2.10", "1.2.9"));
        assert!(newer("v2.0.0", "1.9.9"));
        assert!(newer("1.3.0", "1.3.0-beta"));
        assert!(!newer("1.2.3", "1.2.3"));
        assert!(!newer("1.2.2", "1.2.3"));
        assert!(!newer("1.3.0-beta", "1.3.0"));
        assert!(!newer("garbage", "1.0.0"));
        assert!(!newer("1.3", "1.2.0"));
    }

    #[test]
    fn reads_the_phone_entry_and_refuses_plain_http() {
        let m = serde_json::json!({
            "version": "1.3.0",
            "notes": "Final multi-device release",
            "platforms": {
                "windows-x86_64": { "signature": "x", "url": "https://example.test/setup.exe" },
                "android-aarch64": { "signature": "", "url": "https://example.test/app.apk" },
                "android-x86_64": { "signature": "", "url": "http://example.test/app.apk" }
            }
        });
        assert_eq!(
            phone_entry(&m, "android-aarch64"),
            Some((
                "1.3.0".into(),
                Some("Final multi-device release".into()),
                "https://example.test/app.apk".into()
            ))
        );
        assert_eq!(phone_entry(&m, "android-x86_64"), None, "http is refused");
        assert_eq!(phone_entry(&m, "ios"), None);
    }

    #[test]
    fn installs_only_an_apk_the_check_offered() {
        let found = |download_url: Option<&str>| UpdateInfo {
            current: "2.0.0".into(),
            version: "2.1.0".into(),
            notes: None,
            download_url: download_url.map(str::to_string),
        };
        assert_eq!(
            apk_url(Some(found(Some("https://example.test/app.apk")))),
            Ok("https://example.test/app.apk".into())
        );
        assert!(apk_url(Some(found(None))).is_err());
        assert!(apk_url(None).is_err());
    }
}
