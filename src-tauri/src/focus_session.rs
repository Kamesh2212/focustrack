//! A focus or study session's data: its plan, phase, link to other devices
//! and the session running now. Plain data, so the app's shared state can hold
//! it without depending on the focus engine; `focus.rs` adds the behaviour.

use crate::profiles::{BlockPreview, Profile};
use chrono::NaiveDateTime;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct FocusPlan {
    pub label: String,
    pub focus_mins: u32,
    /// 0 = no breaks
    pub break_mins: u32,
    /// Every 4th break; 0 = same as `break_mins`
    pub long_break_mins: u32,
    pub rounds: u32,
    /// Blocking profile; None = nothing blocked.
    #[serde(default)]
    pub profile_id: Option<i64>,
    /// `focus` | `study`
    #[serde(default = "default_mode")]
    pub mode: String,
    #[serde(default)]
    pub subject: Option<String>,
    /// Free-text goal ("Finish the assignment") or a linked goal.
    #[serde(default)]
    pub goal_text: Option<String>,
    #[serde(default)]
    pub goal_id: Option<i64>,
    /// Study task (its ID, the same on every device; #102).
    #[serde(default)]
    pub task: Option<String>,
    /// The task's title, to show.
    #[serde(default)]
    pub task_title: Option<String>,
}

fn default_mode() -> String {
    "focus".into()
}

impl FocusPlan {
    pub fn validate(&self) -> Result<(), String> {
        if !(1..=240).contains(&self.focus_mins) {
            return Err("Focus time must be between 1 and 240 minutes".into());
        }
        if self.break_mins > 60 || self.long_break_mins > 90 {
            return Err("Breaks can be at most 60 minutes (90 for long breaks)".into());
        }
        if !(1..=12).contains(&self.rounds) {
            return Err("Rounds must be between 1 and 12".into());
        }
        if self.label.trim().is_empty() || self.label.len() > 80 {
            return Err("Give the session a short name".into());
        }
        if self.mode != "focus" && self.mode != "study" {
            return Err("Unknown session mode".into());
        }
        Ok(())
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub enum Phase {
    Focus,
    Break,
}

#[derive(Debug, Clone)]
pub struct ActiveFocus {
    pub plan: FocusPlan,
    pub profile: Option<Profile>,
    pub preview: Option<BlockPreview>,
    pub phase: Phase,
    pub round: u32,
    pub session_id: i64,
    pub start: NaiveDateTime,
    pub end: NaiveDateTime,
    pub stop_requested: Option<NaiveDateTime>,
    /// Shared with other devices (#71).
    pub run: Option<RunLink>,
    /// Paused since (#103): the timer stands still, blocking stays on.
    pub paused: Option<NaiveDateTime>,
}

/// A session running on several devices (#71).
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct RunLink {
    pub id: String,
    /// Started on another device, which keeps it in the history.
    pub joined: bool,
    /// Name of the device that started it.
    pub origin: String,
    /// Device IDs taking part; "*" means all of them.
    pub devices: Vec<String>,
}
