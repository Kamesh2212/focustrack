//! Focus Mode and Study Mode (SRS 2.7; improvements doc §5, §7).
//!
//! The timer runs in the backend (on its own thread), so it keeps going with
//! the window closed. Each focus round and break is a row in
//! `focus_sessions`. A session can use a blocking profile: its apps and
//! websites stay blocked for the whole session (breaks included, unless the
//! profile says otherwise) and open again automatically when it finishes.
//! Ending early follows the profile's rule: allowed, confirm with a phrase,
//! or strict (request, wait a minute, then confirm).

use crate::blocker::AppBlocks;
use crate::db;
use crate::installed;
use crate::limits::notify;
use crate::profiles::{self, AppRef, BlockPreview, Profile};
use crate::tracker::Shared;
use chrono::{Duration, Local, NaiveDateTime, Timelike};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::sync::atomic::Ordering;
use std::sync::Arc;
use std::thread;

pub const STOP_PHRASE: &str = "I want to stop";
pub const STRICT_WAIT_SECS: i64 = 60;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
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
pub struct RunLink {
    pub id: String,
    /// Started on another device, which keeps it in the history.
    pub joined: bool,
    /// Name of the device that started it.
    pub origin: String,
    /// Device IDs taking part; "*" means all of them.
    pub devices: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FocusStatus {
    pub label: String,
    pub mode: String,
    pub subject: Option<String>,
    pub goal_text: Option<String>,
    pub phase: Phase,
    pub round: u32,
    pub rounds: u32,
    pub started_at: String,
    pub ends_at: String,
    /// When the whole plan (all rounds and breaks) finishes.
    pub plan_ends_at: String,
    pub remaining_secs: i64,
    pub total_secs: i64,
    pub profile_name: Option<String>,
    pub blocking: bool,
    pub preview: Option<BlockPreview>,
    /// `allow` | `confirm` | `strict`
    pub end_early: String,
    /// Strict mode: seconds until ending is allowed (after a request).
    pub stop_wait_secs: Option<i64>,
    pub plan: FocusPlan,
    pub run: Option<RunLink>,
    pub paused: bool,
    pub can_pause: bool,
}

/// What happens when a phase ends.
#[derive(Debug, Clone, PartialEq)]
pub enum Next {
    Break { round: u32, mins: u32 },
    Focus { round: u32 },
    Done,
}

/// Pomodoro sequencing: focus → break → focus … with a long break every 4th round.
pub fn next_phase(plan: &FocusPlan, phase: Phase, round: u32) -> Next {
    match phase {
        Phase::Focus if round >= plan.rounds => Next::Done,
        Phase::Focus if plan.break_mins == 0 => Next::Focus { round: round + 1 },
        Phase::Focus => Next::Break {
            round,
            mins: break_len(plan, round),
        },
        Phase::Break => Next::Focus { round: round + 1 },
    }
}

fn break_len(plan: &FocusPlan, round: u32) -> u32 {
    if plan.long_break_mins > 0 && round.is_multiple_of(4) {
        plan.long_break_mins
    } else {
        plan.break_mins
    }
}

/// Remaining seconds of the whole plan after the current phase ends.
fn rest_of_plan_secs(plan: &FocusPlan, phase: Phase, round: u32) -> i64 {
    let mut secs = 0i64;
    let (mut ph, mut r) = (phase, round);
    loop {
        match next_phase(plan, ph, r) {
            Next::Done => break,
            Next::Break { round, mins } => {
                secs += mins as i64 * 60;
                ph = Phase::Break;
                r = round;
            }
            Next::Focus { round } => {
                secs += plan.focus_mins as i64 * 60;
                ph = Phase::Focus;
                r = round;
            }
        }
    }
    secs
}

impl ActiveFocus {
    fn blocking_now(&self) -> bool {
        self.preview.is_some()
            && (self.phase == Phase::Focus
                || !self.profile.as_ref().is_some_and(|p| p.unblock_on_breaks))
    }

    /// Whether the session may be paused (#103): not during a break, not when
    /// it runs on several devices, and not with a strict profile.
    pub fn can_pause(&self) -> bool {
        self.phase == Phase::Focus
            && self.paused.is_none()
            && self.run.is_none()
            && self
                .profile
                .as_ref()
                .is_none_or(|p| p.end_early != "strict")
    }

    pub fn status(&self, now: NaiveDateTime) -> FocusStatus {
        // While paused, the end moves along with the clock.
        let end = self.end + self.paused.map_or(Duration::zero(), |p| now - p);
        let phase_mins = match self.phase {
            Phase::Focus => self.plan.focus_mins,
            Phase::Break => break_len(&self.plan, self.round),
        };
        let end_early = self
            .profile
            .as_ref()
            .map_or("allow".to_string(), |p| p.end_early.clone());
        let stop_wait_secs = self
            .stop_requested
            .map(|t| (STRICT_WAIT_SECS - (now - t).num_seconds()).max(0));
        FocusStatus {
            label: self.plan.label.clone(),
            mode: self.plan.mode.clone(),
            subject: self.plan.subject.clone(),
            goal_text: self.plan.goal_text.clone(),
            phase: self.phase,
            round: self.round,
            rounds: self.plan.rounds,
            started_at: db::fmt_time(self.start),
            ends_at: db::fmt_time(end),
            plan_ends_at: db::fmt_time(
                end + Duration::seconds(rest_of_plan_secs(&self.plan, self.phase, self.round)),
            ),
            remaining_secs: (end - now).num_seconds().max(0),
            total_secs: phase_mins as i64 * 60,
            profile_name: self.profile.as_ref().map(|p| p.name.clone()),
            blocking: self.blocking_now(),
            preview: self.preview.clone(),
            end_early,
            stop_wait_secs,
            plan: self.plan.clone(),
            run: self.run.clone(),
            paused: self.paused.is_some(),
            can_pause: self.can_pause(),
        }
    }
}

fn now() -> NaiveDateTime {
    let t = Local::now().naive_local();
    t.with_nanosecond(0).unwrap_or(t)
}

fn fmt_mins(m: u32) -> String {
    if m >= 60 && m.is_multiple_of(60) {
        format!("{}-hour", m / 60)
    } else {
        format!("{m}-minute")
    }
}

fn insert_row(
    conn: &Connection,
    plan: &FocusPlan,
    phase: Phase,
    secs: i64,
    start: NaiveDateTime,
    blocking: bool,
) -> rusqlite::Result<i64> {
    conn.execute(
        "INSERT INTO focus_sessions (label, kind, planned_secs, day, start_time, block_distracting,
                                     mode, subject, goal_text, goal_id, profile_id, task)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
        params![
            plan.label.trim(),
            if phase == Phase::Focus {
                "focus"
            } else {
                "break"
            },
            secs,
            start.format(db::DAY_FMT).to_string(),
            db::fmt_time(start),
            blocking,
            plan.mode,
            plan.subject
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty()),
            plan.goal_text
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty()),
            plan.goal_id,
            plan.profile_id,
            plan.task,
        ],
    )?;
    Ok(conn.last_insert_rowid())
}

fn close_row(
    conn: &Connection,
    id: i64,
    start: NaiveDateTime,
    end: NaiveDateTime,
    completed: bool,
) -> rusqlite::Result<()> {
    conn.execute(
        "UPDATE focus_sessions SET end_time = ?1, actual_secs = ?2, completed = ?3 WHERE id = ?4",
        params![
            db::fmt_time(end),
            (end - start).num_seconds().max(0),
            completed,
            id
        ],
    )?;
    Ok(())
}

/// Settings key holding the running session, so it survives a crash or restart (#12).
const ACTIVE_KEY: &str = "focus_active";

/// What is saved of the running session. The profile is resolved again on resume.
#[derive(Debug, Serialize, Deserialize)]
struct SavedFocus {
    plan: FocusPlan,
    phase: Phase,
    round: u32,
    session_id: i64,
    start: String,
    end: String,
    #[serde(default)]
    run: Option<RunLink>,
    #[serde(default)]
    paused: Option<String>,
}

/// Saves (or clears) the running session.
fn persist(conn: &Connection, active: Option<&ActiveFocus>) -> rusqlite::Result<()> {
    let value = active
        .and_then(|a| {
            serde_json::to_string(&SavedFocus {
                plan: a.plan.clone(),
                phase: a.phase,
                round: a.round,
                session_id: a.session_id,
                start: db::fmt_time(a.start),
                end: db::fmt_time(a.end),
                run: a.run.clone(),
                paused: a.paused.map(db::fmt_time),
            })
            .ok()
        })
        .unwrap_or_default();
    db::set_setting(conn, ACTIVE_KEY, &value)
}

/// An interruption of a focus session (#10): `quit` (from the app, after
/// confirming) or `closed` (Task Manager, a crash, a forced restart).
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FocusEvent {
    pub at: String,
    pub kind: String,
    pub label: String,
}

pub fn record_event(
    conn: &Connection,
    kind: &str,
    label: &str,
    at: NaiveDateTime,
) -> rusqlite::Result<()> {
    conn.execute(
        "INSERT INTO focus_events (at, day, kind, label) VALUES (?1, ?2, ?3, ?4)",
        params![
            at.format("%Y-%m-%d %H:%M:%S").to_string(),
            at.format("%Y-%m-%d").to_string(),
            kind,
            label
        ],
    )?;
    Ok(())
}

/// Interruptions since `from` (a day), newest first.
pub fn events(conn: &Connection, from: &str) -> rusqlite::Result<Vec<FocusEvent>> {
    let mut stmt = conn.prepare(
        "SELECT at, kind, label FROM focus_events WHERE day >= ?1 ORDER BY at DESC LIMIT 50",
    )?;
    let rows = stmt.query_map(params![from], |r| {
        Ok(FocusEvent {
            at: r.get(0)?,
            kind: r.get(1)?,
            label: r.get(2)?,
        })
    })?;
    rows.collect()
}

/// The saved session's name, if one was running when FocusTrack last stopped.
pub fn saved_label(conn: &Connection) -> rusqlite::Result<Option<String>> {
    Ok(db::get_setting(conn, ACTIVE_KEY)?
        .filter(|s| !s.is_empty())
        .and_then(|raw| serde_json::from_str::<SavedFocus>(&raw).ok())
        .map(|s| s.plan.label))
}

/// At start-up: a session was running and FocusTrack didn't quit cleanly
/// (Task Manager, a crash, a forced shutdown): record it (#10). Then mark this
/// run as not yet cleanly ended.
pub fn note_unclean_exit(conn: &Connection, at: NaiveDateTime) -> rusqlite::Result<bool> {
    let clean = db::get_setting(conn, "clean_exit")?;
    let mut noted = false;
    if let Some(label) = saved_label(conn)? {
        if clean.as_deref() == Some("0") {
            record_event(conn, "closed", &label, at)?;
            noted = true;
        }
    }
    db::set_setting(conn, "clean_exit", "0")?;
    Ok(noted)
}

/// Picks up a session that was running when FocusTrack quit, crashed or the PC
/// restarted, if its plan hasn't finished yet. A phase that ended while
/// FocusTrack wasn't running keeps only the time it actually saw and counts as
/// not completed; the schedule then continues from where it is now. Returns the
/// notification to show.
pub fn resume(
    conn: &Connection,
    shared: &Shared,
    at: NaiveDateTime,
) -> rusqlite::Result<Option<(String, String)>> {
    let Some(raw) = db::get_setting(conn, ACTIVE_KEY)?.filter(|s| !s.is_empty()) else {
        return Ok(None);
    };
    let saved = serde_json::from_str::<SavedFocus>(&raw).ok().and_then(|s| {
        let start = db::parse_time(&s.start)?;
        let end = db::parse_time(&s.end)?;
        Some((s, start, end))
    });
    let Some((s, start, end)) = saved.filter(|(s, _, _)| s.plan.validate().is_ok()) else {
        persist(conn, None)?;
        return Ok(None);
    };
    // A deleted profile means nothing to block; the timer still resumes.
    let (profile, prev) = match s.plan.profile_id.map(|id| preview(conn, id)) {
        Some(Ok((p, v))) => (Some(p), Some(v)),
        _ => (None, None),
    };
    let mut active = ActiveFocus {
        plan: s.plan,
        profile,
        preview: prev,
        phase: s.phase,
        round: s.round,
        session_id: s.session_id,
        start,
        end,
        stop_requested: None,
        run: s.run,
        paused: s.paused.as_deref().and_then(db::parse_time),
    };
    if active.paused.is_none() && at >= active.end {
        let seen: i64 = conn
            .query_row(
                "SELECT actual_secs FROM focus_sessions WHERE id = ?1 AND end_time IS NULL",
                params![active.session_id],
                |r| r.get(0),
            )
            .optional()?
            .unwrap_or(-1);
        if seen >= 0 {
            let seen = seen.clamp(0, (active.end - active.start).num_seconds());
            close_row(
                conn,
                active.session_id,
                active.start,
                active.start + Duration::seconds(seen),
                false,
            )?;
        }
        let (mut phase, mut round, mut phase_end) = (active.phase, active.round, active.end);
        let (phase, round, mins, from) = loop {
            let (ph, r, mins) = match next_phase(&active.plan, phase, round) {
                Next::Done => {
                    if let Some(r) = &active.run {
                        end_run(conn, &r.id, false)?;
                    }
                    persist(conn, None)?;
                    return Ok(None);
                }
                Next::Break { round, mins } => (Phase::Break, round, mins),
                Next::Focus { round } => (Phase::Focus, round, active.plan.focus_mins),
            };
            let from = phase_end;
            (phase, round, phase_end) = (ph, r, from + Duration::minutes(mins as i64));
            if at < phase_end {
                break (ph, r, mins, from);
            }
        };
        active = begin(
            conn,
            active.plan,
            active.profile,
            active.preview,
            phase,
            round,
            mins,
            from,
            active.run,
        )?;
    }
    persist(conn, Some(&active))?;
    let status = active.status(at);
    let note = (
        format!(
            "{} session resumed",
            if active.plan.mode == "study" {
                "Study"
            } else {
                "Focus"
            }
        ),
        format!(
            "\"{}\" picked up where it left off: {} of {}, ends at {}.",
            active.plan.label,
            if active.phase == Phase::Break {
                "break".to_string()
            } else {
                format!("round {}", active.round)
            },
            active.plan.rounds,
            status.plan_ends_at.get(11..16).unwrap_or("")
        ),
    );
    apply_blocks(shared, Some(&active));
    if let Ok(mut f) = shared.focus.lock() {
        *f = Some(active);
    }
    Ok(Some(note))
}

/// Pushes the session's block lists to the blocker and the browser extension.
fn apply_blocks(shared: &Shared, active: Option<&ActiveFocus>) {
    let on = active.filter(|a| a.blocking_now());
    // The session isn't blocking (none running, no profile, or a break that opens
    // things): Focus first may be, until the day's productive time is done.
    let first = if on.is_none() {
        shared.focus_first.lock().ok().and_then(|f| f.clone())
    } else {
        None
    };
    let chosen = match on.and_then(|a| a.preview.as_ref().map(|p| (a, p))) {
        Some((a, p)) => Some((
            format!(
                "{} (until {})",
                a.plan.label,
                a.status(now()).plan_ends_at.get(11..16).unwrap_or("")
            ),
            p.clone(),
        )),
        None => first,
    };
    let (sites, allow_sites, apps) = match chosen.as_ref().map(|(l, p)| (l.clone(), p)) {
        Some((label, p)) => {
            let blocks = if p.mode == "allow_only" {
                AppBlocks {
                    allow_only: Some(p.allowed_apps.iter().map(AppRef::target).collect()),
                    focus_label: Some(label),
                    ..Default::default()
                }
            } else {
                AppBlocks {
                    focus: p.blocked_apps.iter().map(AppRef::target).collect(),
                    focus_label: Some(label),
                    ..Default::default()
                }
            };
            let allow = (p.mode == "allow_only").then(|| p.allowed_sites.clone());
            (p.blocked_sites.clone(), allow, Some(blocks))
        }
        None => (Vec::new(), None, None),
    };
    if let Ok(mut b) = shared.focus_blocklist.lock() {
        *b = sites;
    }
    if let Ok(mut b) = shared.focus_allow_sites.lock() {
        *b = allow_sites;
    }
    if let Ok(mut b) = shared.app_blocks.lock() {
        let limit = std::mem::take(&mut b.limit);
        *b = apps.unwrap_or_default();
        b.limit = limit;
    }
}

/// Blocking without a session: a schedule (#31) or Focus first (see
/// `focusfirst.rs`). Works out what blocks now and updates the blocker.
/// Returns Focus first's status and whether blocking changed.
pub fn refresh_focus_first(
    conn: &Connection,
    shared: &Shared,
    at: NaiveDateTime,
) -> rusqlite::Result<(crate::focusfirst::Status, bool)> {
    let st = crate::focusfirst::status(conn, at)?;
    let standing = crate::schedules::standing(conn, at)?;
    shared.focus_first_blocks.store(
        standing.as_ref().is_some_and(|s| s.kind == "focus_first"),
        Ordering::SeqCst,
    );
    let preview = standing.map(|s| (s.label, s.preview));
    let changed = {
        let Ok(mut f) = shared.focus_first.lock() else {
            return Ok((st, false));
        };
        let same = *f == preview;
        *f = preview;
        !same
    };
    if changed {
        let current = shared.focus.lock().ok().and_then(|f| f.clone());
        apply_blocks(shared, current.as_ref());
    }
    Ok((st, changed))
}

/// Resolves what a profile would block right now (for the pre-start preview).
pub fn preview(conn: &Connection, profile_id: i64) -> Result<(Profile, BlockPreview), String> {
    let p = profiles::get(conn, profile_id)
        .map_err(|e| e.to_string())?
        .ok_or("Profile not found")?;
    let prev = profiles::resolve(conn, &p, &installed::cached()).map_err(|e| e.to_string())?;
    Ok((p, prev))
}

#[allow(clippy::too_many_arguments)]
fn begin(
    conn: &Connection,
    plan: FocusPlan,
    profile: Option<Profile>,
    preview: Option<BlockPreview>,
    phase: Phase,
    round: u32,
    mins: u32,
    at: NaiveDateTime,
    run: Option<RunLink>,
) -> rusqlite::Result<ActiveFocus> {
    let secs = mins as i64 * 60;
    let mut a = ActiveFocus {
        plan,
        profile,
        preview,
        phase,
        round,
        session_id: 0,
        start: at,
        end: at + Duration::seconds(secs),
        stop_requested: None,
        run,
        paused: None,
    };
    // A session joined from another device is in the history once, on that device.
    if !a.run.as_ref().is_some_and(|r| r.joined) {
        a.session_id = insert_row(conn, &a.plan, phase, secs, at, a.blocking_now())?;
    }
    Ok(a)
}

/// Shares a new session with other devices (#71).
fn create_run(
    conn: &Connection,
    plan: &FocusPlan,
    devices: &[String],
) -> rusqlite::Result<RunLink> {
    let id = focustrack_sync_proto::new_id();
    let mut shared_plan = plan.clone();
    shared_plan.profile_id = None;
    shared_plan.goal_id = None;
    let profile: Option<String> = match plan.profile_id {
        Some(p) => conn
            .query_row(
                "SELECT uuid FROM block_profiles WHERE id = ?1",
                params![p],
                |r| r.get(0),
            )
            .optional()?
            .flatten(),
        None => None,
    };
    let start = chrono::Utc::now().timestamp();
    let total = plan.focus_mins as i64 * 60 + rest_of_plan_secs(plan, Phase::Focus, 1);
    conn.execute(
        "INSERT INTO focus_runs (uuid, plan, profile_uuid, start_utc, planned_end_utc, devices, origin)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, (SELECT value FROM user_settings WHERE key = 'device_id'))",
        params![
            id,
            serde_json::to_string(&shared_plan).unwrap_or_default(),
            profile,
            start,
            start + total,
            serde_json::to_string(devices).unwrap_or_default()
        ],
    )?;
    Ok(RunLink {
        id,
        joined: false,
        origin: crate::sync::device_name(conn),
        devices: devices.to_vec(),
    })
}

/// The session a phone must enforce now, even with FocusTrack closed (#69):
/// this device's own (saved while it runs, #12) or one shared with it (#71).
/// Returns (name, blocking until, profile).
pub fn blocking_session(
    conn: &Connection,
    at: NaiveDateTime,
) -> rusqlite::Result<Option<(String, NaiveDateTime, Option<i64>)>> {
    let saved = db::get_setting(conn, ACTIVE_KEY)?
        .filter(|s| !s.is_empty())
        .and_then(|raw| serde_json::from_str::<SavedFocus>(&raw).ok());
    if let Some(s) = saved {
        if let Some(end) = db::parse_time(&s.end) {
            // Paused: blocking goes on; the end moves along (in 10-minute steps,
            // so the phone's plan isn't rewritten all the time).
            let end = match s.paused.as_deref().and_then(db::parse_time) {
                Some(p) => end + Duration::minutes(((at - p).num_minutes().max(0) / 10 + 1) * 10),
                None => end,
            };
            let open_on_breaks = s
                .plan
                .profile_id
                .and_then(|id| profiles::get(conn, id).ok().flatten())
                .is_some_and(|p| p.unblock_on_breaks);
            let until = match (open_on_breaks, s.phase) {
                (true, Phase::Break) => None,
                (true, Phase::Focus) => Some(end),
                _ => Some(end + Duration::seconds(rest_of_plan_secs(&s.plan, s.phase, s.round))),
            };
            if let Some(u) = until.filter(|u| *u > at) {
                return Ok(Some((s.plan.label, u, s.plan.profile_id)));
            }
        }
    }
    let me = db::get_setting(conn, "device_id")?.unwrap_or_default();
    let rows: Vec<(String, i64, String, Option<i64>)> = conn
        .prepare(
            "SELECT r.plan, r.planned_end_utc, r.devices, (SELECT id FROM block_profiles WHERE uuid = r.profile_uuid)
             FROM focus_runs r
             WHERE r.ended_utc IS NULL AND r.planned_end_utc > unixepoch() AND r.origin IS NOT ?1
             ORDER BY r.start_utc DESC",
        )?
        .query_map(params![me], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))?
        .collect::<Result<_, _>>()?;
    for (plan, end, devices, profile) in rows {
        let devices: Vec<String> = serde_json::from_str(&devices).unwrap_or_default();
        let Ok(plan) = serde_json::from_str::<FocusPlan>(&plan) else {
            continue;
        };
        let Some(until) = chrono::DateTime::from_timestamp(end, 0) else {
            continue;
        };
        if devices.iter().any(|d| d == "*" || *d == me) {
            return Ok(Some((
                plan.label,
                until.with_timezone(&Local).naive_local(),
                profile,
            )));
        }
    }
    Ok(None)
}

/// Marks a shared session as over, for the other devices.
fn end_run(conn: &Connection, id: &str, early: bool) -> rusqlite::Result<()> {
    conn.execute(
        "UPDATE focus_runs SET ended_utc = ?2, ended_early = ?3 WHERE uuid = ?1 AND ended_utc IS NULL",
        params![id, chrono::Utc::now().timestamp(), early],
    )?;
    Ok(())
}

fn mode_word(plan: &FocusPlan) -> &'static str {
    if plan.mode == "study" {
        "Study"
    } else {
        "Focus"
    }
}

/// Follows sessions shared by other devices (#71): joins one that includes
/// this device, and ends ours when another device ended it early. Returns the
/// notification to show.
pub fn follow_runs(
    conn: &Connection,
    shared: &Shared,
    at: NaiveDateTime,
) -> rusqlite::Result<Option<(String, String)>> {
    let current = shared.focus.lock().ok().and_then(|f| f.clone());
    if let Some(a) = current {
        let Some(run) = a.run.as_ref() else {
            return Ok(None);
        };
        let state: Option<(Option<i64>, bool)> = conn
            .query_row(
                "SELECT ended_utc, ended_early FROM focus_runs WHERE uuid = ?1",
                params![run.id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()?;
        // Finished on schedule elsewhere: this device's timer ends it too.
        if !matches!(state, Some((Some(_), true))) {
            return Ok(None);
        }
        let Ok(mut f) = shared.focus.lock() else {
            return Ok(None);
        };
        if f.as_ref().and_then(|x| x.run.as_ref()).map(|r| &r.id) != Some(&run.id) {
            return Ok(None);
        }
        if !run.joined {
            close_row(conn, a.session_id, a.start, at.min(a.end), false)?;
        }
        *f = None;
        drop(f);
        persist(conn, None)?;
        apply_blocks(shared, None);
        return Ok(Some((
            format!("{} session ended", mode_word(&a.plan)),
            format!("\"{}\" was ended on another device.", a.plan.label),
        )));
    }

    let me = db::get_setting(conn, "device_id")?.unwrap_or_default();
    let rows: Vec<(String, String, Option<String>, i64, String, String)> = conn
        .prepare(
            "SELECT r.uuid, r.plan, r.profile_uuid, r.start_utc, r.devices, COALESCE(NULLIF(d.name, ''), 'another device')
             FROM focus_runs r LEFT JOIN devices d ON d.id = r.origin
             WHERE r.ended_utc IS NULL AND r.planned_end_utc > unixepoch() AND r.origin IS NOT ?1
             ORDER BY r.start_utc DESC",
        )?
        .query_map(params![me], |r| {
            Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?))
        })?
        .collect::<Result<_, _>>()?;
    for (id, plan, profile_uuid, start_utc, devices, origin) in rows {
        let devices: Vec<String> = serde_json::from_str(&devices).unwrap_or_default();
        if !devices.iter().any(|d| d == "*" || *d == me) {
            continue;
        }
        let Ok(mut plan) = serde_json::from_str::<FocusPlan>(&plan) else {
            continue;
        };
        let Some(start) = chrono::DateTime::from_timestamp(start_utc, 0) else {
            continue;
        };
        if plan.validate().is_err() {
            continue;
        }
        // Where the schedule is now.
        let (mut phase, mut round, mut mins, mut from) = (
            Phase::Focus,
            1,
            plan.focus_mins,
            start.with_timezone(&Local).naive_local(),
        );
        let mut done = false;
        while at >= from + Duration::minutes(mins as i64) {
            from += Duration::minutes(mins as i64);
            match next_phase(&plan, phase, round) {
                Next::Done => {
                    done = true;
                    break;
                }
                Next::Break { round: r, mins: m } => (phase, round, mins) = (Phase::Break, r, m),
                Next::Focus { round: r } => {
                    (phase, round, mins) = (Phase::Focus, r, plan.focus_mins)
                }
            }
        }
        if done {
            continue;
        }
        let profile_id: Option<i64> = match &profile_uuid {
            Some(u) => conn
                .query_row(
                    "SELECT id FROM block_profiles WHERE uuid = ?1",
                    params![u],
                    |r| r.get(0),
                )
                .optional()?,
            None => None,
        };
        plan.profile_id = profile_id;
        let (profile, prev) = match profile_id.map(|p| preview(conn, p)) {
            Some(Ok((p, v))) => (Some(p), Some(v)),
            _ => (None, None),
        };
        let active = ActiveFocus {
            plan,
            profile,
            preview: prev,
            phase,
            round,
            session_id: 0,
            start: from,
            end: from + Duration::minutes(mins as i64),
            stop_requested: None,
            run: Some(RunLink {
                id,
                joined: true,
                origin: origin.clone(),
                devices,
            }),
            paused: None,
        };
        let Ok(mut f) = shared.focus.lock() else {
            return Ok(None);
        };
        if f.is_some() {
            return Ok(None); // started here in the meantime
        }
        *f = Some(active.clone());
        drop(f);
        persist(conn, Some(&active))?;
        apply_blocks(shared, Some(&active));
        let until = active.status(at).plan_ends_at;
        return Ok(Some((
            format!("{} session from {origin}", mode_word(&active.plan)),
            format!(
                "\"{}\" is running here too, until {}.{}",
                active.plan.label,
                until.get(11..16).unwrap_or(""),
                if active.preview.is_some() {
                    " Its blocking applies on this device."
                } else {
                    ""
                }
            ),
        )));
    }
    Ok(None)
}

/// Starts a new plan, on this device and the `devices` given (IDs, or "*"
/// for all; #71). Fails if a session is already running.
pub fn start(
    conn: &Connection,
    shared: &Shared,
    plan: FocusPlan,
    devices: Vec<String>,
) -> Result<FocusStatus, String> {
    plan.validate()?;
    if shared.focus.lock().map(|f| f.is_some()).unwrap_or(false) {
        return Err("A session is already running. End it first.".into());
    }
    let (profile, prev) = match plan.profile_id {
        Some(id) => {
            let (p, prev) = preview(conn, id)?;
            (Some(p), Some(prev))
        }
        None => (None, None),
    };
    let at = now();
    let mins = plan.focus_mins;
    let run = if devices.is_empty() {
        None
    } else {
        Some(create_run(conn, &plan, &devices).map_err(|e| e.to_string())?)
    };
    let active = begin(conn, plan, profile, prev, Phase::Focus, 1, mins, at, run)
        .map_err(|e| e.to_string())?;
    let status = active.status(at);
    persist(conn, Some(&active)).map_err(|e| e.to_string())?;
    apply_blocks(shared, Some(&active));
    if let Ok(mut f) = shared.focus.lock() {
        *f = Some(active);
    }
    Ok(status)
}

/// Strict profiles: ask to end early; ending is possible after a short wait.
pub fn request_stop(shared: &Shared) -> Result<i64, String> {
    let mut f = shared.focus.lock().map_err(|e| e.to_string())?;
    let a = f.as_mut().ok_or("No session is running")?;
    let at = now();
    let t = *a.stop_requested.get_or_insert(at);
    Ok((STRICT_WAIT_SECS - (at - t).num_seconds()).max(0))
}

/// Checks the profile's early-end rule.
pub fn can_stop(a: &ActiveFocus, phrase: Option<&str>, at: NaiveDateTime) -> Result<(), String> {
    let rule = a.profile.as_ref().map_or("allow", |p| p.end_early.as_str());
    let phrase_ok = phrase.is_some_and(|p| p.trim().eq_ignore_ascii_case(STOP_PHRASE));
    match rule {
        "allow" => Ok(()),
        "confirm" if phrase_ok => Ok(()),
        "confirm" => Err(format!("Type \"{STOP_PHRASE}\" to end the session early")),
        _ => match a.stop_requested {
            None => Err("Request to end the session first".into()),
            Some(t) if (at - t).num_seconds() < STRICT_WAIT_SECS => Err(format!(
                "You can end the session in {} seconds",
                STRICT_WAIT_SECS - (at - t).num_seconds()
            )),
            Some(_) if phrase_ok => Ok(()),
            Some(_) => Err(format!("Type \"{STOP_PHRASE}\" to end the session early")),
        },
    }
}

/// Ends the current session early (recorded as not completed).
pub fn stop(conn: &Connection, shared: &Shared, phrase: Option<&str>) -> Result<(), String> {
    let at = now();
    let mut f = shared.focus.lock().map_err(|e| e.to_string())?;
    if let Some(a) = f.as_ref() {
        can_stop(a, phrase, at)?;
        // Paused: its time was saved when it was paused.
        if a.paused.is_none() {
            close_row(conn, a.session_id, a.start, at.min(a.end), false)
                .map_err(|e| e.to_string())?;
        }
        if let Some(r) = &a.run {
            end_run(conn, &r.id, true).map_err(|e| e.to_string())?;
        }
    }
    *f = None;
    drop(f);
    persist(conn, None).map_err(|e| e.to_string())?;
    apply_blocks(shared, None);
    Ok(())
}

/// Pauses the session (#103): the time so far is saved and the timer stands
/// still. Blocking stays on, so a pause isn't a way around it.
pub fn pause(conn: &Connection, shared: &Shared, at: NaiveDateTime) -> Result<(), String> {
    let mut f = shared.focus.lock().map_err(|e| e.to_string())?;
    let a = f.as_mut().ok_or("No session is running")?;
    if a.paused.is_some() || at >= a.end {
        return Ok(());
    }
    if !a.can_pause() {
        return Err(if a.run.is_some() {
            "A session running on several devices can't be paused".into()
        } else if a.phase == Phase::Break {
            "Breaks can't be paused".into()
        } else {
            "This session's blocking profile is strict, so it can't be paused".into()
        });
    }
    close_row(conn, a.session_id, a.start, at, false).map_err(|e| e.to_string())?;
    conn.execute(
        "UPDATE focus_sessions SET paused = 1 WHERE id = ?1",
        params![a.session_id],
    )
    .map_err(|e| e.to_string())?;
    a.paused = Some(at);
    let current = f.clone();
    drop(f);
    persist(conn, current.as_ref()).map_err(|e| e.to_string())
}

/// Goes on after a pause: the rest of the round is a new row in the history,
/// so paused time never counts.
pub fn unpause(conn: &Connection, shared: &Shared, at: NaiveDateTime) -> Result<(), String> {
    let mut f = shared.focus.lock().map_err(|e| e.to_string())?;
    let a = f.as_mut().ok_or("No session is running")?;
    let Some(paused) = a.paused else {
        return Ok(());
    };
    let left = (a.end - paused).num_seconds().max(1);
    a.session_id = insert_row(conn, &a.plan, a.phase, left, at, a.blocking_now())
        .map_err(|e| e.to_string())?;
    a.start = at;
    a.end = at + Duration::seconds(left);
    a.paused = None;
    let current = f.clone();
    drop(f);
    persist(conn, current.as_ref()).map_err(|e| e.to_string())?;
    apply_blocks(shared, current.as_ref());
    Ok(())
}

pub fn status(shared: &Shared) -> Option<FocusStatus> {
    let at = now();
    shared
        .focus
        .lock()
        .ok()
        .and_then(|f| f.as_ref().map(|a| a.status(at)))
}

/// Advances the timer; returns the notification to show, if any.
pub fn tick(
    conn: &Connection,
    shared: &Shared,
    at: NaiveDateTime,
    save_progress: bool,
) -> rusqlite::Result<Option<(String, String)>> {
    let mut guard = match shared.focus.lock() {
        Ok(g) => g,
        Err(_) => return Ok(None),
    };
    let Some(active) = guard.as_ref() else {
        return Ok(None);
    };

    if active.paused.is_some() {
        return Ok(None);
    }
    if at < active.end {
        if save_progress {
            conn.execute(
                "UPDATE focus_sessions SET actual_secs = ?1 WHERE id = ?2",
                params![(at - active.start).num_seconds(), active.session_id],
            )?;
        }
        return Ok(None);
    }

    let a = guard.take().expect("checked above");
    close_row(conn, a.session_id, a.start, a.end, true)?;
    if let (Next::Done, Some(r)) = (next_phase(&a.plan, a.phase, a.round), &a.run) {
        end_run(conn, &r.id, false)?;
    }
    let rounds = a.plan.rounds;
    let note = match next_phase(&a.plan, a.phase, a.round) {
        Next::Done => {
            let unblocked = if a.preview.is_some() {
                " Blocked apps and websites are available again."
            } else {
                ""
            };
            let goal = a
                .plan
                .goal_text
                .as_deref()
                .map(|g| format!(" Did you finish \"{g}\"?"))
                .unwrap_or_default();
            let body = if rounds > 1 {
                format!(
                    "All {rounds} rounds of \"{}\" are done.{unblocked}{goal}",
                    a.plan.label
                )
            } else {
                format!(
                    "You completed a {} session: {}.{unblocked}{goal}",
                    fmt_mins(a.plan.focus_mins),
                    a.plan.label
                )
            };
            (
                if a.plan.mode == "study" {
                    "Study session complete"
                } else {
                    "Focus session complete"
                }
                .to_string(),
                body,
            )
        }
        Next::Break { round, mins } => {
            *guard = Some(begin(
                conn,
                a.plan.clone(),
                a.profile.clone(),
                a.preview.clone(),
                Phase::Break,
                round,
                mins,
                a.end,
                a.run.clone(),
            )?);
            (
                format!("Round {round} of {rounds} done"),
                format!("Time for a {} break.", fmt_mins(mins)),
            )
        }
        Next::Focus { round } => {
            let mins = a.plan.focus_mins;
            *guard = Some(begin(
                conn,
                a.plan.clone(),
                a.profile.clone(),
                a.preview.clone(),
                Phase::Focus,
                round,
                mins,
                a.end,
                a.run.clone(),
            )?);
            (
                "Back to focus".to_string(),
                format!(
                    "Round {round} of {rounds} of \"{}\" has started.",
                    a.plan.label
                ),
            )
        }
    };
    let current = guard.clone();
    drop(guard);
    persist(conn, current.as_ref())?;
    apply_blocks(shared, current.as_ref());
    Ok(Some(note))
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FocusRecord {
    pub id: i64,
    pub label: String,
    pub mode: String,
    pub subject: Option<String>,
    pub goal_text: Option<String>,
    pub goal_id: Option<i64>,
    pub day: String,
    pub start: String,
    pub end: Option<String>,
    pub planned_secs: i64,
    pub actual_secs: i64,
    pub completed: bool,
    /// This stretch ended in a pause (the session went on later).
    pub paused: bool,
}

pub fn history(
    conn: &Connection,
    mode: Option<&str>,
    limit: i64,
) -> rusqlite::Result<Vec<FocusRecord>> {
    let mut stmt = conn.prepare(
        "SELECT id, label, mode, subject, goal_text, goal_id, day, start_time, end_time, planned_secs, actual_secs, completed, paused
         FROM focus_sessions WHERE kind = 'focus' AND end_time IS NOT NULL AND (?1 IS NULL OR mode = ?1)
         ORDER BY start_time DESC LIMIT ?2",
    )?;
    let rows = stmt.query_map(params![mode, limit], |r| {
        Ok(FocusRecord {
            id: r.get(0)?,
            label: r.get(1)?,
            mode: r.get(2)?,
            subject: r.get(3)?,
            goal_text: r.get(4)?,
            goal_id: r.get(5)?,
            day: r.get(6)?,
            start: r.get(7)?,
            end: r.get(8)?,
            planned_secs: r.get(9)?,
            actual_secs: r.get(10)?,
            completed: r.get::<_, i64>(11)? != 0,
            paused: r.get::<_, i64>(12)? != 0,
        })
    })?;
    let out = rows.collect();
    out
}

/// (focused seconds, completed focus rounds) for days in range; `mode` filters focus/study.
pub fn totals_mode(
    conn: &Connection,
    from: &str,
    to: &str,
    mode: Option<&str>,
) -> rusqlite::Result<(i64, i64)> {
    conn.query_row(
        &format!(
            "SELECT COALESCE(SUM(actual_secs), 0), COALESCE(SUM(completed), 0)
             FROM focus_sessions WHERE kind = 'focus' AND day BETWEEN ?1 AND ?2 AND (?3 IS NULL OR mode = ?3)
               AND {}",
            db::in_view("device_id")
        ),
        params![from, to, mode],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )
}

pub fn totals(conn: &Connection, from: &str, to: &str) -> rusqlite::Result<(i64, i64)> {
    totals_mode(conn, from, to, None)
}

/// Consecutive days, ending today (or yesterday), with a completed focus session.
pub fn streak(conn: &Connection, today: chrono::NaiveDate) -> rusqlite::Result<i64> {
    let mut count = 0;
    let mut day = today;
    let has = |d: chrono::NaiveDate| -> rusqlite::Result<bool> {
        conn.query_row(
            "SELECT 1 FROM focus_sessions WHERE kind = 'focus' AND completed = 1 AND day = ?1 LIMIT 1",
            params![d.format(db::DAY_FMT).to_string()],
            |_| Ok(()),
        )
        .optional()
        .map(|o| o.is_some())
    };
    // Today without a session yet doesn't break the streak.
    if !has(day)? {
        day -= Duration::days(1);
    }
    while has(day)? {
        count += 1;
        day -= Duration::days(1);
    }
    Ok(count)
}

/// Whether something Focus first blocks can be solved for right now.
pub fn can_unlock(shared: &Shared, at: NaiveDateTime) -> bool {
    let session = shared
        .focus
        .lock()
        .is_ok_and(|f| f.as_ref().is_some_and(|a| a.blocking_now()));
    let checked = shared
        .checker_seen
        .lock()
        .is_ok_and(|c| c.is_some_and(|t| (at - t).num_seconds() < crate::challenges::CHECKER_SECS));
    !session && checked && shared.focus_first_blocks.load(Ordering::SeqCst)
}

/// A blocked app was opened during Focus first: its LeetCode problem opens in
/// the browser, if solving to unlock is on.
#[cfg(desktop)]
fn app_unlock(app: &tauri::AppHandle, conn: &Connection, shared: &Shared) {
    let wanted = shared.unlock_wanted.lock().ok().and_then(|mut w| w.take());
    let Some((key, name)) = wanted else {
        return;
    };
    if !can_unlock(shared, now()) {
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
    notify(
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
    if !shared.notifications_enabled.load(Ordering::SeqCst) || status(shared).is_some() {
        return;
    }
    let Ok(Some(a)) = crate::schedules::active(conn, now()) else {
        return;
    };
    if db::mark_notified(conn, &format!("schedule:{}", a.id), &a.until).unwrap_or(false) {
        notify(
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
    let Ok(day) = crate::limits::limit_day(conn, now()) else {
        return;
    };
    let left = crate::focusfirst::fmt_left(st.target_secs - st.productive_secs);
    if st.blocking {
        if db::mark_notified(conn, "focusfirst:start", &day).unwrap_or(false) {
            notify(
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
        notify(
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
    if status(shared).is_some() {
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
                    eprintln!("[focus] cannot open database: {e}");
                    return;
                }
            };
            match resume(&conn, &shared, now()) {
                Ok(Some((title, body))) => {
                    if shared.notifications_enabled.load(Ordering::SeqCst) {
                        notify(&app, &title, &body);
                    }
                }
                Ok(None) => {}
                Err(e) => eprintln!("[focus] could not resume the session: {e}"),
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
                    match refresh_focus_first(&conn, &shared, now()) {
                        Ok((st, _)) => {
                            card.set_focus_first(Some(st.clone()));
                            schedule_notice(&app, &conn, &shared);
                            focus_first_notices(&app, &conn, &shared, &st)
                        }
                        Err(e) => eprintln!("[focus] Focus first check failed: {e}"),
                    }
                }
                if ticks.is_multiple_of(3) {
                    match follow_runs(&conn, &shared, now()) {
                        Ok(Some((title, body))) => {
                            if shared.notifications_enabled.load(Ordering::SeqCst) {
                                notify(&app, &title, &body);
                            }
                        }
                        Ok(None) => {}
                        Err(e) => eprintln!("[focus] following shared sessions failed: {e}"),
                    }
                }
                #[cfg(desktop)]
                app_unlock(&app, &conn, &shared);
                match tick(&conn, &shared, now(), ticks.is_multiple_of(15)) {
                    Ok(Some((title, body))) => {
                        if shared.notifications_enabled.load(Ordering::SeqCst) {
                            notify(&app, &title, &body);
                        }
                    }
                    Ok(None) => {}
                    Err(e) => eprintln!("[focus] tick failed: {e}"),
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

#[cfg(test)]
mod tests {
    use super::*;

    fn plan(rounds: u32, brk: u32, long: u32) -> FocusPlan {
        FocusPlan {
            label: "Study".into(),
            focus_mins: 25,
            break_mins: brk,
            long_break_mins: long,
            rounds,
            profile_id: None,
            mode: "focus".into(),
            subject: None,
            goal_text: None,
            goal_id: None,
            task: None,
            task_title: None,
        }
    }

    #[test]
    fn paused_time_never_counts_and_strict_sessions_cant_pause() {
        let conn = db::open_in_memory().unwrap();
        let shared = Shared::new(false, 300);
        let mut p = plan(1, 0, 0);
        p.mode = "study".into();
        start(&conn, &shared, p.clone(), vec![]).unwrap();
        let t0 = shared.focus.lock().unwrap().as_ref().unwrap().start;
        pause(&conn, &shared, t0 + Duration::minutes(10)).unwrap();
        let st = shared
            .focus
            .lock()
            .unwrap()
            .as_ref()
            .unwrap()
            .status(t0 + Duration::minutes(40));
        assert!(st.paused && !st.can_pause);
        assert_eq!((st.remaining_secs, st.total_secs), (15 * 60, 25 * 60));
        // Long past the planned end, and after a restart: still paused.
        let late = t0 + Duration::minutes(60);
        assert!(tick(&conn, &shared, late, true).unwrap().is_none());
        assert!(blocking_session(&conn, late).unwrap().is_some());
        *shared.focus.lock().unwrap() = None;
        resume(&conn, &shared, late).unwrap();
        assert!(shared
            .focus
            .lock()
            .unwrap()
            .as_ref()
            .unwrap()
            .paused
            .is_some());
        unpause(&conn, &shared, late).unwrap();
        let end = late + Duration::minutes(15);
        assert!(tick(&conn, &shared, end, true).unwrap().is_some());
        let h = history(&conn, Some("study"), 10).unwrap();
        assert_eq!(h.iter().map(|r| r.actual_secs).sum::<i64>(), 25 * 60);
        assert_eq!(h.iter().filter(|r| r.completed).count(), 1);
        assert_eq!(h.iter().filter(|r| r.paused).count(), 1);

        // Ending a paused session keeps what was counted.
        start(&conn, &shared, p, vec![]).unwrap();
        let t1 = shared.focus.lock().unwrap().as_ref().unwrap().start;
        pause(&conn, &shared, t1 + Duration::minutes(5)).unwrap();
        stop(&conn, &shared, None).unwrap();
        let newest: i64 = conn
            .query_row(
                "SELECT actual_secs FROM focus_sessions ORDER BY id DESC LIMIT 1",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(newest, 300);

        conn.execute(
            "UPDATE block_profiles SET end_early = 'strict' WHERE name = 'Study Mode'",
            [],
        )
        .unwrap();
        let mut strict = plan(1, 0, 0);
        strict.profile_id = Some(profile_id(&conn, "Study Mode"));
        start(&conn, &shared, strict, vec![]).unwrap();
        let t2 = shared.focus.lock().unwrap().as_ref().unwrap().start;
        let e = pause(&conn, &shared, t2 + Duration::minutes(1)).unwrap_err();
        assert!(e.contains("strict"), "{e}");
    }

    fn profile_id(conn: &Connection, name: &str) -> i64 {
        conn.query_row(
            "SELECT id FROM block_profiles WHERE name = ?1",
            params![name],
            |r| r.get(0),
        )
        .unwrap()
    }

    #[test]
    fn closing_focustrack_during_a_session_is_recorded() {
        let conn = db::open_in_memory().unwrap();
        let at = |h, m| {
            chrono::NaiveDate::from_ymd_opt(2026, 11, 18)
                .unwrap()
                .and_hms_opt(h, m, 0)
                .unwrap()
        };
        // First run: nothing running, nothing to record.
        assert!(!note_unclean_exit(&conn, at(8, 0)).unwrap());
        // A session is saved as running, and FocusTrack ends without a clean exit.
        let saved = SavedFocus {
            plan: plan(1, 5, 15),
            phase: Phase::Focus,
            round: 1,
            session_id: 1,
            start: "2026-11-18 09:00:00".into(),
            end: "2026-11-18 09:25:00".into(),
            run: None,
            paused: None,
        };
        db::set_setting(&conn, ACTIVE_KEY, &serde_json::to_string(&saved).unwrap()).unwrap();
        assert!(
            note_unclean_exit(&conn, at(9, 10)).unwrap(),
            "closed during the session"
        );
        // Clean exit (Quit from the app): nothing recorded on the next start.
        db::set_setting(&conn, "clean_exit", "1").unwrap();
        assert!(!note_unclean_exit(&conn, at(9, 12)).unwrap());
        record_event(&conn, "quit", "Study", at(9, 20)).unwrap();
        let ev = events(&conn, "2026-11-18").unwrap();
        assert_eq!(
            ev.iter()
                .map(|e| (e.kind.as_str(), e.label.as_str()))
                .collect::<Vec<_>>(),
            [("quit", "Study"), ("closed", "Study")]
        );
        assert!(events(&conn, "2026-11-19").unwrap().is_empty());
    }

    /// Simulates FocusTrack quitting: the in-memory session and blocks are gone.
    fn restart() -> Shared {
        Shared::new(false, 300)
    }

    #[test]
    fn focus_first_blocks_when_no_session_runs() {
        let conn = db::open_in_memory().unwrap();
        let shared = Shared::new(false, 300);
        let label = |sh: &Shared| sh.app_blocks.lock().unwrap().focus_label.clone();
        let on = crate::focusfirst::Config {
            enabled: true,
            mins: 60,
            ..Default::default()
        };
        crate::focusfirst::set(&conn, on, None, now()).unwrap();
        let (st, changed) = refresh_focus_first(&conn, &shared, now()).unwrap();
        assert!(st.blocking && changed);
        assert_eq!(label(&shared).as_deref(), Some("Focus first"));
        // A session that blocks nothing doesn't switch Focus first off…
        start(&conn, &shared, plan(1, 0, 0), vec![]).unwrap();
        assert_eq!(
            label(&shared).as_deref(),
            Some("Focus first"),
            "no way around it"
        );
        stop(&conn, &shared, None).unwrap();
        // …a session with a profile takes over while it runs…
        let deep = profile_id(&conn, "Work Mode");
        start(
            &conn,
            &shared,
            FocusPlan {
                profile_id: Some(deep),
                ..plan(1, 0, 0)
            },
            vec![],
        )
        .unwrap();
        assert_ne!(label(&shared).as_deref(), Some("Focus first"));
        // …and Focus first is back when it ends.
        stop(&conn, &shared, None).unwrap();
        assert_eq!(label(&shared).as_deref(), Some("Focus first"));
        // Skipped: nothing blocked.
        crate::focusfirst::skip_today(&conn, Some(crate::focusfirst::GIVE_UP_PHRASE), now())
            .unwrap();
        refresh_focus_first(&conn, &shared, now()).unwrap();
        assert_eq!(label(&shared), None);
    }

    #[test]
    fn session_resumes_after_restart() {
        let conn = db::open_in_memory().unwrap();
        let shared = Shared::new(false, 300);
        let p = FocusPlan {
            profile_id: Some(profile_id(&conn, "Study Mode")),
            ..plan(1, 0, 0)
        };
        start(&conn, &shared, p, vec![]).unwrap();
        let t0 = shared.focus.lock().unwrap().as_ref().unwrap().start;

        let shared = restart();
        let note = resume(&conn, &shared, t0 + Duration::minutes(10))
            .unwrap()
            .expect("resumed");
        assert_eq!(note.0, "Focus session resumed");
        let st = status(&shared).expect("running again");
        assert_eq!((st.phase, st.round), (Phase::Focus, 1));
        assert_eq!(st.started_at, db::fmt_time(t0), "same timer, not restarted");
        assert!(st.blocking);
        assert!(shared
            .focus_blocklist
            .lock()
            .unwrap()
            .contains(&"youtube.com".to_string()));

        // Finishing normally clears the saved session.
        tick(&conn, &shared, t0 + Duration::minutes(25), false)
            .unwrap()
            .unwrap();
        assert!(resume(&conn, &restart(), t0 + Duration::minutes(26))
            .unwrap()
            .is_none());
    }

    #[test]
    fn stopping_clears_the_saved_session() {
        let conn = db::open_in_memory().unwrap();
        let shared = Shared::new(false, 300);
        start(&conn, &shared, plan(1, 0, 0), vec![]).unwrap();
        stop(&conn, &shared, None).unwrap();
        assert!(resume(&conn, &restart(), now()).unwrap().is_none());
    }

    #[test]
    fn resume_skips_phases_missed_while_off() {
        let conn = db::open_in_memory().unwrap();
        let shared = Shared::new(false, 300);
        // 25 min focus, 5 min break, 2 rounds.
        start(&conn, &shared, plan(2, 5, 0), vec![]).unwrap();
        let t0 = shared.focus.lock().unwrap().as_ref().unwrap().start;
        tick(&conn, &shared, t0 + Duration::minutes(10), true).unwrap();

        // Off from minute 10 to minute 40: round 2 runs from 30 to 55.
        let shared = restart();
        resume(&conn, &shared, t0 + Duration::minutes(40))
            .unwrap()
            .expect("resumed");
        let st = status(&shared).unwrap();
        assert_eq!((st.phase, st.round), (Phase::Focus, 2));
        assert_eq!(st.started_at, db::fmt_time(t0 + Duration::minutes(30)));

        // Round 1 keeps only the 10 minutes FocusTrack saw and isn't completed.
        let (secs, done): (i64, bool) = conn
            .query_row(
                "SELECT actual_secs, completed FROM focus_sessions ORDER BY id LIMIT 1",
                [],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .unwrap();
        assert_eq!((secs, done), (600, false));
        // The missed break was never recorded.
        let rows: i64 = conn
            .query_row("SELECT COUNT(*) FROM focus_sessions", [], |r| r.get(0))
            .unwrap();
        assert_eq!(rows, 2);
    }

    #[test]
    fn plan_that_ended_while_off_is_not_resumed() {
        let conn = db::open_in_memory().unwrap();
        let shared = Shared::new(false, 300);
        start(&conn, &shared, plan(1, 0, 0), vec![]).unwrap();
        let t0 = shared.focus.lock().unwrap().as_ref().unwrap().start;
        let shared = restart();
        assert!(resume(&conn, &shared, t0 + Duration::hours(3))
            .unwrap()
            .is_none());
        assert!(status(&shared).is_none());
        let open: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM focus_sessions WHERE end_time IS NULL",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(open, 0, "the interrupted round is closed");
        assert!(resume(&conn, &shared, t0 + Duration::hours(3))
            .unwrap()
            .is_none());
    }

    #[test]
    fn pomodoro_sequence() {
        let p = plan(4, 5, 15);
        assert_eq!(
            next_phase(&p, Phase::Focus, 1),
            Next::Break { round: 1, mins: 5 }
        );
        assert_eq!(next_phase(&p, Phase::Break, 1), Next::Focus { round: 2 });
        assert_eq!(next_phase(&p, Phase::Focus, 4), Next::Done);
        assert_eq!(
            next_phase(&plan(8, 5, 15), Phase::Focus, 4),
            Next::Break { round: 4, mins: 15 }
        );
        assert_eq!(next_phase(&plan(1, 0, 0), Phase::Focus, 1), Next::Done);
        assert_eq!(
            next_phase(&plan(3, 0, 0), Phase::Focus, 1),
            Next::Focus { round: 2 }
        );
        // 4 × 25 with 5-minute breaks: after round 1 there are 3 breaks and 3 rounds left.
        assert_eq!(
            rest_of_plan_secs(&p, Phase::Focus, 1),
            (3 * 5 + 3 * 25) * 60
        );
    }

    #[test]
    fn validation() {
        assert!(plan(4, 5, 15).validate().is_ok());
        assert!(FocusPlan {
            focus_mins: 0,
            ..plan(1, 0, 0)
        }
        .validate()
        .is_err());
        assert!(FocusPlan {
            rounds: 0,
            ..plan(1, 0, 0)
        }
        .validate()
        .is_err());
        assert!(FocusPlan {
            label: " ".into(),
            ..plan(1, 0, 0)
        }
        .validate()
        .is_err());
        assert!(FocusPlan {
            mode: "nap".into(),
            ..plan(1, 0, 0)
        }
        .validate()
        .is_err());
    }

    #[test]
    fn profile_blocks_whole_session_and_restores_access() {
        let conn = db::open_in_memory().unwrap();
        let shared = Shared::new(false, 300);
        let t = now();
        db::get_or_create_app(&conn, "steam.exe", "", || "Steam".into(), t).unwrap();
        let p = FocusPlan {
            focus_mins: 1,
            break_mins: 1,
            profile_id: Some(profile_id(&conn, "Study Mode")),
            ..plan(2, 1, 0)
        };

        let st = start(&conn, &shared, p.clone(), vec![]).unwrap();
        assert!(st.blocking);
        assert!(
            start(&conn, &shared, p, vec![]).is_err(),
            "one session at a time"
        );
        assert!(shared
            .focus_blocklist
            .lock()
            .unwrap()
            .contains(&"youtube.com".to_string()));
        assert!(shared
            .app_blocks
            .lock()
            .unwrap()
            .focus
            .iter()
            .any(|t| t.exe == "steam.exe"));

        let t0 = shared.focus.lock().unwrap().as_ref().unwrap().start;
        let n = tick(&conn, &shared, t0 + Duration::seconds(60), false)
            .unwrap()
            .unwrap();
        assert_eq!(n.0, "Round 1 of 2 done");
        assert!(
            shared
                .app_blocks
                .lock()
                .unwrap()
                .focus
                .iter()
                .any(|t| t.exe == "steam.exe"),
            "still blocked during the break"
        );

        tick(&conn, &shared, t0 + Duration::seconds(120), false)
            .unwrap()
            .unwrap();
        let done = tick(&conn, &shared, t0 + Duration::seconds(180), false)
            .unwrap()
            .unwrap();
        assert_eq!(done.0, "Focus session complete");
        assert!(done.1.contains("available again"));
        assert!(status(&shared).is_none());
        assert!(shared.focus_blocklist.lock().unwrap().is_empty());
        assert!(shared.app_blocks.lock().unwrap().focus.is_empty());

        let day = t0.format(db::DAY_FMT).to_string();
        assert_eq!(totals(&conn, &day, &day).unwrap(), (120, 2));
    }

    #[test]
    fn early_end_rules() {
        let conn = db::open_in_memory().unwrap();
        let shared = Shared::new(false, 300);
        // Study Mode = confirm with a phrase.
        start(
            &conn,
            &shared,
            FocusPlan {
                profile_id: Some(profile_id(&conn, "Study Mode")),
                ..plan(1, 0, 0)
            },
            vec![],
        )
        .unwrap();
        assert!(stop(&conn, &shared, None).is_err());
        assert!(stop(&conn, &shared, Some("nope")).is_err());
        stop(&conn, &shared, Some(" i want to stop ")).unwrap();
        assert!(status(&shared).is_none());

        // Deep Focus = strict: request, wait, then confirm.
        start(
            &conn,
            &shared,
            FocusPlan {
                profile_id: Some(profile_id(&conn, "Deep Focus")),
                ..plan(1, 0, 0)
            },
            vec![],
        )
        .unwrap();
        assert!(shared.app_blocks.lock().unwrap().allow_only.is_some());
        let a = shared.focus.lock().unwrap().clone().unwrap();
        assert!(
            can_stop(&a, Some(STOP_PHRASE), a.start).is_err(),
            "must request first"
        );
        let requested = ActiveFocus {
            stop_requested: Some(a.start),
            ..a
        };
        assert!(can_stop(
            &requested,
            Some(STOP_PHRASE),
            requested.start + Duration::seconds(30)
        )
        .is_err());
        assert!(can_stop(
            &requested,
            Some(STOP_PHRASE),
            requested.start + Duration::seconds(61)
        )
        .is_ok());

        let h = history(&conn, None, 10).unwrap();
        assert_eq!(h.len(), 1);
        assert!(!h[0].completed);
    }

    #[test]
    fn study_sessions_are_counted_separately() {
        let conn = db::open_in_memory().unwrap();
        let shared = Shared::new(false, 300);
        start(
            &conn,
            &shared,
            FocusPlan {
                mode: "study".into(),
                subject: Some("Maths".into()),
                focus_mins: 1,
                ..plan(1, 0, 0)
            },
            vec![],
        )
        .unwrap();
        let t0 = shared.focus.lock().unwrap().as_ref().unwrap().start;
        let n = tick(&conn, &shared, t0 + Duration::seconds(60), false)
            .unwrap()
            .unwrap();
        assert_eq!(n.0, "Study session complete");
        let day = t0.format(db::DAY_FMT).to_string();
        assert_eq!(
            totals_mode(&conn, &day, &day, Some("study")).unwrap(),
            (60, 1)
        );
        assert_eq!(
            totals_mode(&conn, &day, &day, Some("focus")).unwrap(),
            (0, 0)
        );
        assert_eq!(
            history(&conn, Some("study"), 5).unwrap()[0]
                .subject
                .as_deref(),
            Some("Maths")
        );
    }

    #[test]
    fn streak_counts_consecutive_days() {
        let conn = db::open_in_memory().unwrap();
        let today = chrono::NaiveDate::from_ymd_opt(2026, 11, 18).unwrap();
        for d in [16, 17] {
            conn.execute(
                "INSERT INTO focus_sessions (label, kind, planned_secs, day, start_time, end_time, actual_secs, completed)
                 VALUES ('x', 'focus', 60, ?1, ?1 || ' 09:00:00', ?1 || ' 09:01:00', 60, 1)",
                params![format!("2026-11-{d}")],
            )
            .unwrap();
        }
        assert_eq!(
            streak(&conn, today).unwrap(),
            2,
            "today not done yet keeps the streak"
        );
    }
}
