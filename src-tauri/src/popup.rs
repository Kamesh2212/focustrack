//! The small always-on-top timer that pops up while a focus or study session
//! or a LeetCode challenge runs. It loads the same UI as the main window at
//! `#mini`.

use tauri::{AppHandle, Manager};
#[cfg(desktop)]
use tauri::{PhysicalPosition, WebviewUrl, WebviewWindowBuilder};

pub const LABEL: &str = "mini";
const WIDTH: f64 = 320.0;
const HEIGHT: f64 = 200.0;

/// Shows the timer pop-up (bottom-right of the screen), creating it if needed.
/// Phones have no floating windows; the app's own focus screen is used instead.
#[cfg(mobile)]
pub fn open(_app: &AppHandle) {}

/// Shows the timer pop-up (bottom-right of the screen), creating it if needed.
#[cfg(desktop)]
pub fn open(app: &AppHandle) {
    if let Some(w) = app.get_webview_window(LABEL) {
        let _ = w.show();
        return;
    }
    let built = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App("index.html#mini".into()))
        .title("FocusTrack timer")
        .inner_size(WIDTH, HEIGHT)
        .resizable(false)
        .maximizable(false)
        .minimizable(false)
        .decorations(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .focused(false)
        .build();
    match built {
        Ok(w) => {
            if let (Ok(Some(monitor)), Ok(size)) = (w.current_monitor(), w.outer_size()) {
                let area = monitor.work_area();
                let x = area.position.x + area.size.width as i32 - size.width as i32 - 24;
                let y = area.position.y + area.size.height as i32 - size.height as i32 - 24;
                let _ = w.set_position(PhysicalPosition::new(x, y));
            }
        }
        Err(e) => crate::applog!("[popup] could not open the focus timer: {e}"),
    }
}

/// Removes the pop-up (when the session ends).
pub fn close(app: &AppHandle) {
    if let Some(w) = app.get_webview_window(LABEL) {
        let _ = w.destroy();
    }
}

/// What the pop-up should do after the running timers changed.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Change {
    Show,
    Remove,
}

/// Keeps the pop-up in step with the timers running on this device.
///
/// Timers start and end in many places (the app, the browser extension, time
/// running out, another device), so the pop-up follows what is running instead
/// of each of them opening and closing it. It shows when a timer starts and
/// goes once none is left. Hiding it with × lasts until another timer starts.
#[derive(Debug, Default)]
pub struct Follow {
    running: Vec<String>,
}

impl Follow {
    /// `running`: one key per timer, the same for as long as that timer runs.
    pub fn update(&mut self, running: Vec<String>) -> Option<Change> {
        let started = running.iter().any(|k| !self.running.contains(k));
        let all_ended = running.is_empty() && !self.running.is_empty();
        self.running = running;
        if started {
            Some(Change::Show)
        } else if all_ended {
            Some(Change::Remove)
        } else {
            None
        }
    }
}

/// The keys [`Follow`] follows: the sessions among the running timers. A
/// session is one timer for all its rounds and breaks, so hiding the pop-up
/// lasts until the session ends.
pub fn followed(timers: &[crate::timers::Timer]) -> Vec<String> {
    timers
        .iter()
        .filter(|t| t.kind.opens_popup())
        .map(|t| t.key.clone())
        .collect()
}

pub fn apply(app: &AppHandle, change: Change) {
    match change {
        Change::Show => open(app),
        Change::Remove => close(app),
    }
}

/// Short "what's blocked" text for the start notification.
pub fn blocked_summary(p: &crate::profiles::BlockPreview) -> String {
    if p.mode == "allow_only" {
        let n = p.allowed_apps.len();
        return format!(
            "Only {n} approved app{} and their websites are allowed",
            if n == 1 { "" } else { "s" }
        );
    }
    let mut names: Vec<&str> = p
        .blocked_apps
        .iter()
        .map(|a| a.name.as_str())
        .take(3)
        .collect();
    let more_apps = p.blocked_apps.len().saturating_sub(names.len());
    let sites = p.blocked_sites.len();
    if names.is_empty() && sites == 0 {
        return "Nothing is blocked".into();
    }
    let mut parts = Vec::new();
    if !names.is_empty() {
        if more_apps > 0 {
            names.push("…");
        }
        parts.push(names.join(", "));
    }
    if sites > 0 {
        parts.push(format!(
            "{sites} website{}",
            if sites == 1 { "" } else { "s" }
        ));
    }
    format!("{} blocked", parts.join(" and "))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::profiles::{AppRef, BlockPreview};

    fn app(name: &str) -> AppRef {
        AppRef {
            name: name.into(),
            exe_name: format!("{name}.exe"),
            category: "Gaming".into(),
            path: None,
        }
    }

    #[test]
    fn summary_text() {
        let p = BlockPreview {
            mode: "block".into(),
            blocked_apps: vec![app("Steam"), app("Genshin Impact")],
            blocked_sites: vec!["youtube.com".into(); 12],
            ..Default::default()
        };
        assert_eq!(
            blocked_summary(&p),
            "Steam, Genshin Impact and 12 websites blocked"
        );
        let many = BlockPreview {
            blocked_apps: vec![app("A"), app("B"), app("C"), app("D")],
            ..p.clone()
        };
        assert_eq!(blocked_summary(&many), "A, B, C, … and 12 websites blocked");
    }

    fn keys(k: &[&str]) -> Vec<String> {
        k.iter().map(|s| s.to_string()).collect()
    }

    #[test]
    fn follow_shows_when_a_timer_starts_and_removes_when_none_is_left() {
        let mut f = Follow::default();
        assert_eq!(f.update(keys(&[])), None, "nothing running at start");
        assert_eq!(f.update(keys(&["focus"])), Some(Change::Show));
        assert_eq!(f.update(keys(&["focus"])), None, "still running");
        assert_eq!(f.update(keys(&[])), Some(Change::Remove));
        assert_eq!(f.update(keys(&[])), None, "removed once");
    }

    #[test]
    fn follow_shows_again_for_a_challenge_started_during_a_session() {
        // The user hid the pop-up during the session; a new timer brings it back.
        let mut f = Follow::default();
        f.update(keys(&["focus"]));
        assert_eq!(
            f.update(keys(&["focus", "challenge:c1"])),
            Some(Change::Show)
        );
        // The session ends, the challenge goes on: the pop-up stays.
        assert_eq!(f.update(keys(&["challenge:c1"])), None);
        // The next problem is a new challenge.
        assert_eq!(f.update(keys(&["challenge:c2"])), Some(Change::Show));
        assert_eq!(f.update(keys(&[])), Some(Change::Remove));
        assert_eq!(
            blocked_summary(&BlockPreview {
                mode: "block".into(),
                ..Default::default()
            }),
            "Nothing is blocked"
        );
    }
}
