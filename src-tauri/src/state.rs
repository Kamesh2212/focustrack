//! The app's live, in-memory state, shared by the background threads (tracker,
//! limits, focus, blocker, browser API) and the UI commands.
//!
//! Plain data only: the modules that use it hold the behaviour. Keeping it
//! apart from them means none of them depends on another just to reach it.

use crate::focus_session::ActiveFocus;
use crate::identity::Target;
use crate::mindful::Urge;
use crate::pairing::Pairing;
use crate::profiles::BlockPreview;
use chrono::NaiveDateTime;
use serde::Serialize;
use std::collections::{HashMap, HashSet};
use std::sync::atomic::{AtomicBool, AtomicU64};
use std::sync::Mutex;
use std::time::Instant;

/// State shared between the background threads, the local API and the UI
/// commands. Each part is locked (or atomic) on its own.
pub struct Shared {
    pub paused: AtomicBool,
    pub idle_threshold_secs: AtomicU64,
    /// Set after history is deleted so the tracker forgets its open row ids.
    pub reset_requested: AtomicBool,
    pub shutdown: AtomicBool,
    pub stopped: AtomicBool,
    pub status: Mutex<LiveStatus>,
    /// Latest report from each browser's extension, keyed by browser family.
    pub browsers: Mutex<HashMap<String, BrowserReport>>,
    /// Lower-case exe names and domains that have an enabled usage limit.
    /// These keep counting while tracking is paused (so pausing can't be
    /// used to get around a limit).
    pub limited: Mutex<HashSet<String>>,
    /// Apps with an enabled usage limit, recognised by identity (#5).
    pub limited_apps: Mutex<Vec<Target>>,
    /// Apps the blocker couldn't close because they run as administrator.
    pub needs_admin: Mutex<HashSet<String>>,
    /// Another FocusTrack start asked this one to show its window.
    pub show_requested: AtomicBool,
    /// Domains the extensions should block (limit reached, blocking on).
    pub blocklist: Mutex<Vec<String>>,
    /// Distracting domains blocked while a focus round is running.
    pub focus_blocklist: Mutex<Vec<String>>,
    /// "Allow only" focus profiles: the only domains that may be visited.
    pub focus_allow_sites: Mutex<Option<Vec<String>>>,
    /// Apps to close (limits reached, focus session) — enforced by `blocker.rs`.
    pub app_blocks: Mutex<AppBlocks>,
    pub focus: Mutex<Option<ActiveFocus>>,
    /// Blocking without a focus session (a schedule, #31, or Focus first),
    /// with its label for the blocker.
    pub focus_first: Mutex<Option<(String, BlockPreview)>>,
    /// Focus first (not a schedule or session) is what blocks now.
    pub focus_first_blocks: AtomicBool,
    /// When the extension last said it can read LeetCode results (#108).
    pub checker_seen: Mutex<Option<NaiveDateTime>>,
    /// A blocked app the user just opened, to solve for (exe, name).
    pub unlock_wanted: Mutex<Option<(String, String)>>,
    /// #32: the pause on screen, apps opened anyway (until when), the sites
    /// the extension pauses, and urges waiting to be recorded.
    pub pause: Mutex<Option<PauseRequest>>,
    pub pause_allowed: Mutex<HashMap<String, NaiveDateTime>>,
    pub pause_sites: Mutex<Option<PauseSites>>,
    pub urge_queue: Mutex<Vec<Urge>>,
    /// Block sites in every browser through the hosts file (needs Administrator mode, #9).
    pub system_site_blocking: AtomicBool,
    /// What the hosts-file blocking is doing right now.
    pub hosts: Mutex<HostsState>,
    pub website_tracking: AtomicBool,
    pub server_running: AtomicBool,
    /// An open pairing for the browser extension (#16).
    pub pairing: Mutex<Option<Pairing>>,
    /// When an unpaired extension last tried to connect (#16).
    pub unpaired_seen: Mutex<Option<NaiveDateTime>>,
    pub notifications_enabled: AtomicBool,
    pub break_reminder_mins: AtomicU64,
}

impl Shared {
    pub fn new(paused: bool, idle_threshold_secs: u64) -> Self {
        Self {
            paused: AtomicBool::new(paused),
            idle_threshold_secs: AtomicU64::new(idle_threshold_secs),
            reset_requested: AtomicBool::new(false),
            shutdown: AtomicBool::new(false),
            stopped: AtomicBool::new(false),
            status: Mutex::new(LiveStatus {
                state: "starting".into(),
                ..Default::default()
            }),
            browsers: Mutex::new(HashMap::new()),
            limited: Mutex::new(HashSet::new()),
            limited_apps: Mutex::new(Vec::new()),
            needs_admin: Mutex::new(HashSet::new()),
            show_requested: AtomicBool::new(false),
            blocklist: Mutex::new(Vec::new()),
            focus_blocklist: Mutex::new(Vec::new()),
            focus_allow_sites: Mutex::new(None),
            app_blocks: Mutex::new(AppBlocks::default()),
            focus: Mutex::new(None),
            focus_first: Mutex::new(None),
            focus_first_blocks: AtomicBool::new(false),
            checker_seen: Mutex::new(None),
            unlock_wanted: Mutex::new(None),
            pause: Mutex::new(None),
            pause_allowed: Mutex::new(HashMap::new()),
            pause_sites: Mutex::new(None),
            urge_queue: Mutex::new(Vec::new()),
            system_site_blocking: AtomicBool::new(true),
            hosts: Mutex::new(HostsState::default()),
            website_tracking: AtomicBool::new(true),
            server_running: AtomicBool::new(false),
            pairing: Mutex::new(None),
            unpaired_seen: Mutex::new(None),
            notifications_enabled: AtomicBool::new(true),
            break_reminder_mins: AtomicU64::new(0),
        }
    }

    pub fn status(&self) -> LiveStatus {
        let mut status: LiveStatus = self.status.lock().map(|s| s.clone()).unwrap_or_default();
        // Phones have no live tracker to report a pause (#151).
        if cfg!(mobile) && self.paused.load(std::sync::atomic::Ordering::SeqCst) {
            status.state = "paused".into();
        }
        status
    }
}

#[derive(Debug, Clone, Serialize, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS), ts(export))]
pub struct LiveStatus {
    /// `starting` | `active` | `idle` | `locked` | `paused`
    pub state: String,
    pub app_name: Option<String>,
    pub exe_name: Option<String>,
    /// Active website when a browser is in front and its extension reports.
    pub domain: Option<String>,
    /// When the current app session / idle period started.
    pub since: Option<String>,
    pub idle_secs: u64,
}

/// Hosts-file blocking (#9).
#[derive(Debug, Clone, Default, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HostsState {
    /// Sites currently listed in the hosts file.
    pub sites: usize,
    /// Why it couldn't update the file, if it couldn't.
    pub error: Option<String>,
    /// FocusTrack's sites are still in the hosts file although this copy can't
    /// manage it (not administrator): they stay blocked until removed.
    pub stale: bool,
}

#[derive(Debug, Clone)]
pub struct BrowserReport {
    pub domain: Option<String>,
    pub focused: bool,
    pub at: NaiveDateTime,
}

#[derive(Debug, Clone, Default)]
pub struct AppBlocks {
    /// Limit reached: what to block, and when enforcement starts.
    pub limit: Vec<(Target, NaiveDateTime)>,
    /// Blocked by the focus session's profile.
    pub focus: Vec<Target>,
    /// "Allow only" focus profiles: the apps that may be in front.
    pub allow_only: Option<Vec<Target>>,
    /// Shown in notifications, e.g. "Deep work until 17:30".
    pub focus_label: Option<String>,
    /// Browser families without a connected FocusTrack extension, closed while
    /// a focus block runs and sites can't be blocked any other way (#9).
    pub unprotected_browsers: Vec<String>,
}

/// The pause on screen right now.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PauseRequest {
    /// Exe name, lowercase.
    pub key: String,
    pub name: String,
    pub secs: u32,
    pub allow_mins: u32,
    /// Urges so far today (before this one).
    pub today: i64,
    #[serde(skip)]
    pub pid: u32,
    #[serde(skip)]
    pub shown: Option<Instant>,
}

/// For the extension: the sites that get a pause, or None when it's off.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PauseSites {
    pub sites: Vec<String>,
    pub secs: u32,
    pub allow_mins: u32,
}
