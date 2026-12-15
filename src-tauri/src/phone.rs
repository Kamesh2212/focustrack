//! Phone screen time (#68): turns the operating system's foreground events
//! (Android usage access, via the `focustrack-usage` plugin) into usage
//! sessions in the same tables the Windows tracker writes. From there the
//! dashboard, reports, goals and sync treat phone usage like any other.
//!
//! Android keeps about a week of events, so FocusTrack imports whenever the
//! app runs (on start, when it comes back to the front, and every minute
//! while open) and remembers how far it got.

use crate::db;
use crate::limits::{self, Notice};
use crate::profiles::{AppRef, BlockPreview};
use chrono::{Local, NaiveDateTime, TimeZone};
use rusqlite::Connection;
use tauri_plugin_focustrack_usage::{kind, UsageEvent};

/// How far back the first import looks.
const FIRST_IMPORT_DAYS: i64 = 7;
/// Ignored: the notification shade and similar system surfaces.
const IGNORED: &[&str] = &[
    "com.android.systemui",
    // "Allow … to …?" dialogs open over the app that asked.
    "com.google.android.permissioncontroller",
    "com.android.permissioncontroller",
];

/// An app in the foreground from `start` to `end` (Unix milliseconds).
#[derive(Debug, Clone, PartialEq)]
pub struct Span {
    pub package: String,
    pub start: i64,
    pub end: i64,
}

/// An app leaving and coming back within this long (switching between its own
/// screens) is one session, not two.
const SAME_APP_GAP_MS: i64 = 2000;

/// Foreground spans from events (sorted by time). Time on a home screen
/// (`home` launchers) isn't app use. Also returns the start of a span still
/// open at the end, so the next import can pick it up from there.
pub fn spans(events: &[UsageEvent], home: &[String]) -> (Vec<Span>, Option<i64>) {
    let mut out = Vec::new();
    // The app in front: (package, since).
    let mut current: Option<(String, i64)> = None;
    // An app that just paused: (package, since, paused at). It may resume a
    // moment later on another of its screens.
    let mut paused: Option<(String, i64, i64)> = None;
    let push = |out: &mut Vec<Span>, package: String, start: i64, end: i64| {
        if end - start >= 1000 {
            out.push(Span {
                package,
                start,
                end,
            });
        }
    };
    let flush = |out: &mut Vec<Span>, paused: &mut Option<(String, i64, i64)>| {
        if let Some((p, start, end)) = paused.take() {
            push(out, p, start, end);
        }
    };
    for e in events {
        match e.kind {
            kind::ACTIVITY_RESUMED if !IGNORED.contains(&e.package.as_str()) => {
                if current.as_ref().is_some_and(|(p, _)| *p == e.package) {
                    continue; // another screen of the same app
                }
                // Back to the same app within a moment: carry on its session.
                if let Some((p, start, at)) = paused.take() {
                    if p == e.package && e.time - at <= SAME_APP_GAP_MS {
                        current = Some((p, start));
                        continue;
                    }
                    push(&mut out, p, start, at);
                }
                if let Some((p, start)) = current.take() {
                    push(&mut out, p, start, e.time);
                }
                if !home.contains(&e.package) {
                    current = Some((e.package.clone(), e.time));
                }
            }
            kind::ACTIVITY_PAUSED => {
                if current.as_ref().is_some_and(|(p, _)| *p == e.package) {
                    flush(&mut out, &mut paused);
                    let (p, start) = current.take().expect("checked above");
                    paused = Some((p, start, e.time));
                }
            }
            kind::SCREEN_NON_INTERACTIVE | kind::KEYGUARD_SHOWN => {
                flush(&mut out, &mut paused);
                if let Some((p, start)) = current.take() {
                    push(&mut out, p, start, e.time);
                }
            }
            _ => {}
        }
    }
    flush(&mut out, &mut paused);
    let open = current.map(|(_, start)| start);
    (out, open)
}

fn local(ms: i64) -> Option<NaiveDateTime> {
    Local
        .timestamp_millis_opt(ms)
        .single()
        .map(|t| t.naive_local().with_nanosecond_zero())
}

trait NoNanos {
    fn with_nanosecond_zero(self) -> Self;
}

impl NoNanos for NaiveDateTime {
    fn with_nanosecond_zero(self) -> Self {
        use chrono::Timelike;
        self.with_nanosecond(0).unwrap_or(self)
    }
}

/// Writes spans as usage sessions, split at midnight like the desktop tracker.
pub fn record(
    conn: &Connection,
    spans: &[Span],
    labels: &std::collections::HashMap<String, String>,
) -> rusqlite::Result<usize> {
    let mut written = 0;
    for s in spans {
        let (Some(mut start), Some(end)) = (local(s.start), local(s.end)) else {
            continue;
        };
        let name = labels
            .get(&s.package)
            .cloned()
            .unwrap_or_else(|| s.package.clone());
        let (app, _) = db::get_or_create_app(conn, &s.package, "", || name, start)?;
        while start < end {
            let midnight =
                (start.date() + chrono::Duration::days(1)).and_time(chrono::NaiveTime::MIN);
            let part_end = end.min(midnight);
            let id = db::insert_usage(conn, app, start)?;
            db::update_span(conn, db::SpanKind::Usage, id, start, part_end)?;
            written += 1;
            start = part_end;
        }
    }
    Ok(written)
}

/// Where the next import starts (Unix milliseconds).
pub fn import_since(conn: &Connection, now_ms: i64) -> rusqlite::Result<i64> {
    Ok(db::get_setting(conn, "phone_usage_since")?
        .and_then(|v| v.parse::<i64>().ok())
        .unwrap_or(now_ms - FIRST_IMPORT_DAYS * 86_400_000))
}

/// Records events newer than the last import, and moves the import point on.
///
/// The app and the background job may import at the same moment, from
/// separate processes. The write lock is taken first and the starting point
/// re-read inside it, so the second one only sees what the first left over:
/// no session is ever recorded twice. Returns (sessions added, next start,
/// since when the app still in front has been used without a pause).
pub fn record_events(
    conn: &Connection,
    events: &mut [UsageEvent],
    labels: &std::collections::HashMap<String, String>,
    home: &[String],
    now_ms: i64,
) -> rusqlite::Result<(usize, i64, Option<i64>)> {
    conn.execute_batch("BEGIN IMMEDIATE")?;
    let result = (|| {
        let since = import_since(conn, now_ms)?;
        events.sort_by_key(|e| e.time);
        let fresh: Vec<UsageEvent> = events.iter().filter(|e| e.time >= since).cloned().collect();
        let (spans, open) = spans(&fresh, home);
        // #151: paused time never reaches the database.
        let pauses = crate::pause_log::load(conn)?;
        let spans: Vec<Span> = spans
            .into_iter()
            .flat_map(|s| {
                crate::pause_log::outside(&pauses, s.start, s.end)
                    .into_iter()
                    .map(move |(start, end)| Span {
                        start,
                        end,
                        ..s.clone()
                    })
            })
            .collect();
        let n = record(conn, &spans, labels)?;
        // Next time, start from the app still in front (it isn't recorded yet).
        let next = open.unwrap_or(now_ms).max(since);
        db::set_setting(conn, "phone_usage_since", &next.to_string())?;
        let open_since = open.and_then(|from| {
            let (start, end) = *crate::pause_log::outside(&pauses, from, now_ms).last()?;
            (end == now_ms).then_some(start)
        });
        Ok((n, next, open_since))
    })();
    match result {
        Ok(v) => {
            conn.execute_batch("COMMIT")?;
            Ok(v)
        }
        Err(e) => {
            let _ = conn.execute_batch("ROLLBACK");
            Err(e)
        }
    }
}

/// Imports new phone usage. Returns how many sessions were added, or `None`
/// when usage access isn't granted.
pub fn import<R: tauri::Runtime>(
    app: &tauri::AppHandle<R>,
    conn: &Connection,
) -> Result<Option<usize>, String> {
    use tauri_plugin_focustrack_usage::UsageExt;
    let usage = app.usage();
    if !usage.has_access()? {
        return Ok(None);
    }
    let now = Local::now().timestamp_millis();
    let since = import_since(conn, now).map_err(|e| e.to_string())?;
    let mut got = usage.events(since, now)?;
    let (n, ..) = record_events(conn, &mut got.events, &got.labels, &got.home, now)
        .map_err(|e| e.to_string())?;
    Ok(Some(n))
}

/// The break reminder (#152), only while an app is in front: a use that
/// already ended needs no break. Marks it as sent.
fn break_reminder(
    conn: &Connection,
    open_since: Option<i64>,
    now_ms: i64,
) -> rusqlite::Result<Option<Notice>> {
    let (Some(since), Some(now)) = (open_since.and_then(local), local(now_ms)) else {
        return Ok(None);
    };
    let settings = db::load_settings(conn)?;
    if !settings.notifications_enabled || settings.paused {
        return Ok(None);
    }
    let day = now.date().format("%Y-%m-%d").to_string();
    let mut spans = crate::analytics::own_active_spans(conn, &day, &day)?;
    // The app in front isn't recorded yet. Like recorded use, it counts from midnight.
    spans.push((since.max(now.date().and_time(chrono::NaiveTime::MIN)), now));
    let Some(n) = limits::break_notice(&spans, now, settings.break_reminder_mins, "phone") else {
        return Ok(None);
    };
    Ok(db::mark_notified(conn, &n.key, &day)?.then_some(n))
}

/// Input from the background job: events read by Android while the app was closed.
// Used by the Android background job (and tests).
#[cfg_attr(not(target_os = "android"), allow(dead_code))]
#[derive(serde::Deserialize)]
pub struct BackgroundInput {
    pub events: Vec<UsageEvent>,
    #[serde(default)]
    pub labels: std::collections::HashMap<String, String>,
    #[serde(default)]
    pub home: Vec<String>,
}

/// What the background job reports back (JSON).
// Used by the Android background job (and tests).
#[cfg_attr(not(target_os = "android"), allow(dead_code))]
#[derive(serde::Serialize, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct BackgroundResult {
    pub imported: usize,
    /// Where the next import should start reading.
    pub next_since: i64,
    /// Whether a sync ran and finished.
    pub synced: bool,
    pub error: Option<String>,
    /// A notification for Android to show.
    pub notice: Option<Notice>,
}

/// The background job (#68): record events read while the app was closed,
/// then sync once if this device is signed in. Runs without the app's UI or
/// runtime, in the same app process (Android WorkManager → JNI).
// Used by the Android background job (and tests).
#[cfg_attr(not(target_os = "android"), allow(dead_code))]
pub fn background_run(data_dir: &std::path::Path, input_json: &str) -> BackgroundResult {
    let mut out = BackgroundResult::default();
    let mut input: BackgroundInput = match serde_json::from_str(input_json) {
        Ok(i) => i,
        Err(e) => {
            out.error = Some(format!("bad input: {e}"));
            return out;
        }
    };
    let mut conn = match db::open(&data_dir.join("focustrack.db")) {
        Ok(c) => c,
        Err(e) => {
            out.error = Some(format!("database: {e}"));
            return out;
        }
    };
    let now = Local::now().timestamp_millis();
    let open_since = match record_events(&conn, &mut input.events, &input.labels, &input.home, now)
    {
        Ok((n, next, open_since)) => {
            out.imported = n;
            out.next_since = next;
            open_since
        }
        Err(e) => {
            out.error = Some(format!("import: {e}"));
            return out;
        }
    };
    let enabled = db::get_setting(&conn, "sync_enabled")
        .ok()
        .flatten()
        .as_deref()
        == Some("1");
    if enabled {
        let handle = crate::sync::SyncHandle::new(data_dir.to_path_buf());
        match crate::sync::sync_once(&handle, &mut conn) {
            Ok(()) => out.synced = true,
            Err(e) => out.error = Some(format!("sync: {e}")),
        }
    }
    if let Err(e) = import_urges(&conn, data_dir) {
        out.error.get_or_insert(format!("urges: {e}"));
    }
    match break_reminder(&conn, open_since, now) {
        Ok(n) => out.notice = n,
        Err(e) => {
            out.error.get_or_insert(format!("break reminder: {e}"));
        }
    }
    // The background job runs without the app: respect the quotes setting.
    crate::quotes::set_enabled(
        db::get_setting(&conn, "show_quotes")
            .ok()
            .flatten()
            .as_deref()
            != Some("0"),
    );
    if let Err(e) = write_blocks(&conn, data_dir, &mut String::new()) {
        out.error.get_or_insert(format!("blocks: {e}"));
    }
    out
}

// ---------------------------------------------------------- blocking (#69)

/// What the Android blocker (an accessibility service in `plugins/usage`)
/// enforces. Written to `blocks.json` next to the database, so it works with
/// FocusTrack closed.
#[derive(Debug, Default, serde::Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct BlockPlan {
    /// `used_secs` counts this phone's usage up to here (Unix ms); the blocker
    /// adds what Android recorded since.
    pub counted_until: i64,
    /// Today's paused times before `counted_until` (Unix ms, from and to):
    /// nothing was recorded for them, so the blocker adds Android's count
    /// and pausing never gets round a limit (#151).
    pub uncounted: Vec<(i64, i64)>,
    /// Start of today (Unix ms): earlier usage doesn't count toward limits.
    pub day_start: i64,
    pub focus: Option<FocusBlock>,
    pub limits: Vec<LimitBlock>,
    /// "+15 min" extensions left today.
    pub extensions_left: i64,
    /// Websites to block right now (focus session or Focus first, used-up
    /// website limits): the phone's DNS filter answers "no such site" (#84).
    pub sites: Vec<String>,
    /// #32: apps that get a breathing pause first (when the pause is on).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pause: Option<PausePlan>,
}

#[derive(Debug, serde::Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PausePlan {
    pub packages: Vec<String>,
    pub secs: u32,
    pub allow_mins: u32,
}

#[derive(Debug, serde::Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FocusBlock {
    pub label: String,
    /// Unix ms.
    pub until: i64,
    /// `block`: `packages` are blocked; `allow_only`: everything else is.
    pub mode: String,
    pub packages: Vec<String>,
    /// Shown on the block screen instead of "… is on until …" (Focus first).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub note: Option<String>,
    /// Motivational quotes for the phone's "focus is on" notification (#49),
    /// shown one after another.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub quotes: Vec<String>,
}

#[derive(Debug, serde::Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct LimitBlock {
    pub id: i64,
    pub name: String,
    pub packages: Vec<String>,
    /// The limit plus today's extensions.
    pub allowed_secs: i64,
    pub used_secs: i64,
    /// `block` | `warn_then_block`
    pub action: String,
}

/// Android package names look like `com.example.app` (not `app.exe` or a path).
fn is_package(key: &str) -> bool {
    let k = key.to_ascii_lowercase();
    k.contains('.') && !k.ends_with(".exe") && !k.contains(['\\', '/', ' '])
}

/// The websites of blocked apps, so the browser is no way round (#134).
fn app_sites<'a>(packages: impl IntoIterator<Item = &'a String>) -> Vec<String> {
    packages
        .into_iter()
        .flat_map(|p| crate::categories::sites_for_app(p))
        .map(str::to_string)
        .collect()
}

fn ms(t: NaiveDateTime) -> i64 {
    Local
        .from_local_datetime(&t)
        .earliest()
        .map(|t| t.timestamp_millis())
        .unwrap_or_else(|| t.and_utc().timestamp_millis())
}

pub fn block_plan(conn: &Connection, now: NaiveDateTime) -> rusqlite::Result<BlockPlan> {
    let mut limits = Vec::new();
    let mut sites: Vec<String> = Vec::new();
    for l in crate::limits::current_status(conn, now)? {
        if !l.enabled || l.action == "notify" {
            continue;
        }
        // A used-up limit's websites (its own and its group's, #6), on any device
        // for limits across devices.
        let used_up = l.used_secs >= l.daily_limit_secs + l.extra_secs;
        if used_up {
            sites.extend(l.site_keys());
        }
        let group_apps: Vec<String> = l
            .members
            .iter()
            .filter(|m| m.is_app() && is_package(&m.key))
            .map(|m| m.key.clone())
            .collect();
        let mut packages: Vec<String> = if l.target_type == "app" {
            if is_package(&l.key) {
                vec![l.key.to_ascii_lowercase()]
            } else {
                Vec::new()
            }
        } else if l.reach == "all" {
            // youtube.com across devices: the YouTube app on the phone (#70).
            crate::categories::apps_for_site(&l.key)
                .into_iter()
                .map(String::from)
                .collect()
        } else {
            Vec::new()
        };
        for p in group_apps {
            if !packages.contains(&p) {
                packages.push(p);
            }
        }
        if used_up {
            sites.extend(app_sites(&packages));
        }
        if !packages.is_empty() {
            limits.push(LimitBlock {
                id: l.id,
                name: l.display_name().to_string(),
                packages,
                allowed_secs: l.daily_limit_secs + l.extra_secs,
                used_secs: l.used_secs,
                action: l.action.clone(),
            });
        }
    }
    // A session on this phone blocks what it started with; one started on
    // another device, what the profile says now.
    let running = crate::focus::blocking_session(conn, now)?;
    let mut blocks = None;
    if let Some((_, _, Some(id))) = running {
        blocks = match crate::focus::started_with(conn, id)? {
            Some(s) => Some((s.categories, s.preview)),
            None => crate::profiles::preview(conn, id)
                .ok()
                .map(|(p, v)| (p.categories, v)),
        };
    }
    // The phone's plan lists packages: add the well-known apps of the profile's
    // categories, even before first use.
    let on_phone = |categories: &[String], mut p: BlockPreview| {
        let apps = if p.mode == "allow_only" {
            &mut p.allowed_apps
        } else {
            &mut p.blocked_apps
        };
        apps.extend(
            crate::categories::android_apps_in(categories)
                .into_iter()
                .map(|pkg| AppRef {
                    name: pkg.into(),
                    exe_name: pkg.into(),
                    category: "Other".into(),
                    path: None,
                }),
        );
        p
    };
    let session = running.and_then(|(label, until, _)| {
        blocks.map(|(categories, p)| (label, until, on_phone(&categories, p)))
    });
    // A schedule (#31), or Focus first until the day's productive time is done.
    // A session adds to it.
    let standing = crate::schedules::standing(conn, now)?.map(|mut s| {
        for (categories, p) in &mut s.parts {
            *p = on_phone(categories, p.clone());
        }
        if let Some(all) = s
            .parts
            .iter()
            .map(|(_, p)| p.clone())
            .reduce(|a, b| a.combined(&b))
        {
            s.preview = all;
        }
        s
    });
    let block = |label: String, until: NaiveDateTime, p: &BlockPreview, note: Option<String>| {
        let apps = if p.mode == "allow_only" {
            &p.allowed_apps
        } else {
            &p.blocked_apps
        };
        let mut packages: Vec<String> = apps
            .iter()
            .map(|a| a.exe_name.to_ascii_lowercase())
            .filter(|e| is_package(e))
            .collect();
        packages.sort();
        packages.dedup();
        FocusBlock {
            quotes: crate::quotes::for_seed(&format!("{label}|{}", ms(until)), 12),
            label,
            until: ms(until),
            mode: p.mode.clone(),
            packages,
            note,
        }
    };
    let focus = match (&session, &standing) {
        (Some((label, until, p)), Some(s)) => {
            let note = s
                .note
                .as_ref()
                .map(|n| format!("\"{label}\" is on until {}. {n}", until.format("%H:%M")));
            // The later end: after the earlier one the plan is rewritten.
            Some(block(
                label.clone(),
                (*until).max(s.until),
                &p.combined(&s.preview),
                note,
            ))
        }
        (Some((label, until, p)), None) => Some(block(label.clone(), *until, p, None)),
        (None, Some(s)) => Some(FocusBlock {
            quotes: crate::quotes::for_seed(&format!("{}|{}", s.name, ms(s.until)), 12),
            ..block(s.label.clone(), s.until, &s.preview, s.note.clone())
        }),
        (None, None) => None,
    };
    let day = crate::clock::limit_day(conn, now)?;
    let per_day = db::load_settings(conn)?.overrides_per_day;
    let used: i64 = conn.query_row(
        "SELECT COALESCE(SUM(count), 0) FROM limit_overrides WHERE day = ?1",
        rusqlite::params![day],
        |r| r.get(0),
    )?;
    let day_start = ms(now.date().and_hms_opt(0, 0, 0).unwrap_or(now));
    // Nothing imported yet: none of today's phone usage is counted.
    let counted_until = db::get_setting(conn, "phone_usage_since")?
        .and_then(|v| v.parse().ok())
        .unwrap_or(day_start);
    // The sites the session's and the schedule's (or Focus first's) profiles block.
    let previews = session
        .iter()
        .map(|(_, _, p)| p)
        .chain(standing.iter().flat_map(|s| s.parts.iter().map(|(_, p)| p)));
    // Only what a profile names: allow-only's "everything else" adds nothing.
    for p in previews.filter(|p| p.mode != "allow_only") {
        sites.extend(p.blocked_sites.iter().cloned());
        sites.extend(app_sites(p.blocked_apps.iter().map(|a| &a.exe_name)));
    }
    sites.retain(|s| crate::hosts::valid_domain(s));
    sites.sort();
    sites.dedup();
    let cfg = crate::mindful::load(conn)?;
    let pause = if cfg.enabled {
        let (apps, _) = crate::mindful::targets(conn)?;
        let mut packages: Vec<String> = apps.into_iter().filter(|a| is_package(a)).collect();
        packages.sort();
        Some(PausePlan {
            packages,
            secs: cfg.secs,
            allow_mins: cfg.allow_mins,
        })
    } else {
        None
    };
    let uncounted =
        crate::pause_log::within(&crate::pause_log::load(conn)?, day_start, counted_until);
    Ok(BlockPlan {
        counted_until,
        uncounted,
        day_start,
        focus,
        limits,
        extensions_left: (per_day - used).max(0),
        sites,
        pause,
    })
}

/// One line of `urges.jsonl`, written by the phone's blocker (#32).
#[derive(serde::Deserialize)]
struct PhoneUrge {
    /// Unix ms.
    at: i64,
    key: String,
    #[serde(default)]
    name: String,
    outcome: String,
}

/// Records the urges the phone's blocker wrote (blocked apps, pause answers)
/// and removes the file. Returns how many were new.
pub fn import_urges(conn: &Connection, data_dir: &std::path::Path) -> Result<usize, String> {
    let file = data_dir.join("urges.jsonl");
    if !file.exists() {
        return Ok(0);
    }
    // Move it aside first: the blocker keeps appending to a new file meanwhile.
    let taken = data_dir.join("urges.jsonl.importing");
    std::fs::rename(&file, &taken).map_err(|e| e.to_string())?;
    let text = std::fs::read_to_string(&taken).unwrap_or_default();
    let mut n = 0;
    for line in text.lines().filter(|l| !l.trim().is_empty()) {
        let Ok(u) = serde_json::from_str::<PhoneUrge>(line) else {
            continue;
        };
        let at = chrono::DateTime::from_timestamp_millis(u.at)
            .map(|t| t.with_timezone(&Local).naive_local());
        let urge = crate::mindful::Urge {
            kind: "app".into(),
            name: if u.name.is_empty() {
                u.key.clone()
            } else {
                u.name
            },
            key: u.key,
            outcome: u.outcome,
            at,
        };
        if crate::mindful::record(conn, &urge, Local::now().naive_local())
            .map_err(|e| e.to_string())?
        {
            n += 1;
        }
    }
    let _ = std::fs::remove_file(&taken);
    Ok(n)
}

/// Writes the plan for the blocker if it changed; returns whether it did.
pub fn write_blocks(
    conn: &Connection,
    data_dir: &std::path::Path,
    last: &mut String,
) -> Result<bool, String> {
    let plan = block_plan(conn, Local::now().naive_local()).map_err(|e| e.to_string())?;
    let json = serde_json::to_string(&plan).map_err(|e| e.to_string())?;
    if json == *last {
        return Ok(false);
    }
    let tmp = data_dir.join("blocks.json.tmp");
    std::fs::write(&tmp, &json).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, data_dir.join("blocks.json")).map_err(|e| e.to_string())?;
    *last = json;
    Ok(true)
}

/// "+15 min" on the phone's block screen: the same rules as on a computer.
#[cfg_attr(not(target_os = "android"), allow(dead_code))]
pub fn extend_limit(data_dir: &std::path::Path, limit_id: i64) -> Result<(), String> {
    let conn = db::open(&data_dir.join("focustrack.db")).map_err(|e| e.to_string())?;
    let now = Local::now().naive_local();
    let day = crate::clock::limit_day(&conn, now).map_err(|e| e.to_string())?;
    let per_day = db::load_settings(&conn)
        .map_err(|e| e.to_string())?
        .overrides_per_day;
    crate::limits::override_limit(&conn, limit_id, &day, per_day)?;
    write_blocks(&conn, data_dir, &mut String::new())?;
    Ok(())
}

/// JNI entry point for the block screen's "+15 min" (`com.focustrack.usage.Blocker.extend`).
/// Returns "" when it worked, otherwise the reason.
#[cfg(target_os = "android")]
#[no_mangle]
pub extern "system" fn Java_com_focustrack_usage_Blocker_extend<'l>(
    mut env: jni::JNIEnv<'l>,
    _class: jni::objects::JClass<'l>,
    data_dir: jni::objects::JString<'l>,
    limit_id: jni::sys::jlong,
) -> jni::objects::JString<'l> {
    let dir: String = env
        .get_string(&data_dir)
        .map(Into::into)
        .unwrap_or_default();
    let result = std::panic::catch_unwind(|| extend_limit(std::path::Path::new(&dir), limit_id))
        .unwrap_or_else(|_| Err("FocusTrack couldn't add the time".into()));
    env.new_string(result.err().unwrap_or_default())
        .unwrap_or_else(|_| jni::objects::JObject::null().into())
}

/// JNI entry point for the WorkManager job in `plugins/usage`
/// (`com.focustrack.usage.BackgroundImport.run`).
#[cfg(target_os = "android")]
#[no_mangle]
pub extern "system" fn Java_com_focustrack_usage_BackgroundImport_run<'l>(
    mut env: jni::JNIEnv<'l>,
    _class: jni::objects::JClass<'l>,
    data_dir: jni::objects::JString<'l>,
    input: jni::objects::JString<'l>,
) -> jni::objects::JString<'l> {
    let dir: String = env
        .get_string(&data_dir)
        .map(Into::into)
        .unwrap_or_default();
    let json: String = env.get_string(&input).map(Into::into).unwrap_or_default();
    let result = std::panic::catch_unwind(|| background_run(std::path::Path::new(&dir), &json))
        .unwrap_or_else(|_| BackgroundResult {
            error: Some("background import crashed".into()),
            ..Default::default()
        });
    let text = serde_json::to_string(&result).unwrap_or_default();
    env.new_string(text)
        .unwrap_or_else(|_| jni::objects::JObject::null().into())
}

/// Imports every minute while the app runs (and right away on start).
#[cfg(mobile)]
pub fn spawn<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    db_path: std::path::PathBuf,
    sync: std::sync::Arc<crate::sync::SyncHandle>,
) {
    std::thread::Builder::new()
        .name("focustrack-phone-usage".into())
        .spawn(move || {
            // Keep importing (and syncing) every ~15 minutes while the app is closed.
            if let Some(dir) = db_path.parent().and_then(|d| d.to_str()) {
                use tauri_plugin_focustrack_usage::UsageExt;
                if let Err(e) = app.usage().enable_background(dir) {
                    crate::applog!("[phone] couldn't schedule background import: {e}");
                }
            }
            let conn = match db::open(&db_path) {
                Ok(c) => c,
                Err(e) => {
                    crate::applog!("[phone] cannot open database: {e}");
                    return;
                }
            };
            // Import every minute; keep the blocker's plan current every few
            // seconds (a limit or focus session started in the app) (#69).
            let mut last_import: Option<std::time::Instant> = None;
            let mut last_plan = String::new();
            loop {
                if last_import.is_none_or(|t| t.elapsed() >= std::time::Duration::from_secs(60)) {
                    last_import = Some(std::time::Instant::now());
                    match import(&app, &conn) {
                        Ok(Some(n)) if n > 0 => sync.wake(),
                        Ok(_) => {}
                        Err(e) => crate::applog!("[phone] usage import failed: {e}"),
                    }
                }
                if let Some(dir) = db_path.parent() {
                    if let Err(e) = import_urges(&conn, dir) {
                        crate::applog!("[phone] couldn't record urges: {e}");
                    }
                    if let Err(e) = write_blocks(&conn, dir, &mut last_plan) {
                        crate::applog!("[phone] couldn't update the block plan: {e}");
                    }
                }
                std::thread::sleep(std::time::Duration::from_secs(5));
            }
        })
        .expect("failed to spawn phone usage thread");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn known_apps_are_blocked_before_their_first_use() {
        let conn = db::open_in_memory().unwrap();
        let now = Local::now()
            .naive_local()
            .date()
            .and_hms_opt(9, 0, 0)
            .unwrap();
        crate::focusfirst::set(
            &conn,
            crate::focusfirst::Config {
                enabled: true,
                mins: 60,
                ..Default::default()
            },
            None,
            now,
        )
        .unwrap();
        // Snapchat was never opened since FocusTrack came: Study Mode still blocks it.
        let plan = block_plan(&conn, now).unwrap();
        let f = plan.focus.expect("Focus first blocks");
        assert!(
            f.packages.contains(&"com.snapchat.android".to_string()),
            "{:?}",
            f.packages
        );
        assert!(
            !f.packages.contains(&"com.whatsapp".to_string()),
            "Communication isn't blocked"
        );
    }

    #[test]
    fn the_plan_lists_paused_apps_and_urges_come_back() {
        let conn = db::open_in_memory().unwrap();
        let now = Local::now().naive_local();
        let (insta, _) = db::get_or_create_app(
            &conn,
            "com.instagram.android",
            "",
            || "Instagram".into(),
            now,
        )
        .unwrap();
        let social: i64 = conn
            .query_row(
                "SELECT id FROM categories WHERE name = 'Social Media'",
                [],
                |r| r.get(0),
            )
            .unwrap();
        conn.execute(
            "UPDATE applications SET category_id = ?1 WHERE id = ?2",
            rusqlite::params![social, insta],
        )
        .unwrap();
        assert!(
            block_plan(&conn, now).unwrap().pause.is_none(),
            "off by default"
        );
        crate::mindful::set(
            &conn,
            crate::mindful::PauseConfig {
                enabled: true,
                secs: 10,
                allow_mins: 15,
            },
        )
        .unwrap();
        let pause = block_plan(&conn, now).unwrap().pause.unwrap();
        assert_eq!(pause.packages, vec!["com.instagram.android".to_string()]);

        let dir = std::env::temp_dir().join(format!("ft-urges-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let ms = Local::now().timestamp_millis();
        std::fs::write(
            dir.join("urges.jsonl"),
            format!(
                "{{\"at\":{ms},\"key\":\"com.instagram.android\",\"name\":\"Instagram\",\"outcome\":\"resisted\"}}
not json
{{\"at\":{ms},\"key\":\"com.instagram.android\",\"name\":\"Instagram\",\"outcome\":\"opened\"}}
"
            ),
        )
        .unwrap();
        assert_eq!(import_urges(&conn, &dir).unwrap(), 2);
        assert!(!dir.join("urges.jsonl").exists());
        assert_eq!(import_urges(&conn, &dir).unwrap(), 0, "nothing new");
        let day = crate::clock::limit_day(&conn, now).unwrap();
        let s = crate::mindful::summary(&conn, &day, &day).unwrap();
        assert_eq!((s.resisted, s.opened), (1, 1));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn editing_or_deleting_the_running_profile_lifts_nothing_on_the_phone() {
        let conn = db::open_in_memory().unwrap();
        let mut profile = crate::profiles::Profile {
            id: None,
            name: "No phone".into(),
            mode: "block".into(),
            categories: vec!["Social Media".into()],
            apps: vec![],
            sites: vec!["reddit.com".into()],
            unblock_on_breaks: false,
            end_early: "strict".into(),
            builtin: false,
        };
        let id = crate::profiles::save(&conn, &profile).unwrap();
        profile.id = Some(id);
        let shared = crate::state::Shared::new(false, 300);
        crate::focus::start(
            &conn,
            &shared,
            crate::focus::FocusPlan {
                label: "Exam prep".into(),
                focus_mins: 25,
                break_mins: 5,
                long_break_mins: 0,
                rounds: 1,
                profile_id: Some(id),
                mode: "focus".into(),
                subject: None,
                goal_text: None,
                goal_id: None,
                task: None,
                task_title: None,
            },
            vec![],
        )
        .unwrap();
        let blocked = || {
            let plan = block_plan(&conn, Local::now().naive_local()).unwrap();
            (plan.focus.map(|f| f.packages), plan.sites)
        };
        let started = blocked();
        assert!(started.0.as_ref().is_some_and(|p| !p.is_empty()));
        assert!(started.1.iter().any(|s| s == "reddit.com"));

        profile.categories.clear();
        profile.sites.clear();
        crate::profiles::save(&conn, &profile).unwrap();
        assert_eq!(blocked(), started);

        crate::profiles::delete(&conn, id).unwrap();
        assert_eq!(blocked(), started);
    }

    #[test]
    fn blocked_apps_block_their_websites_too() {
        let conn = db::open_in_memory().unwrap();
        let t = Local::now().naive_local();
        let youtube = db::get_or_create_app(
            &conn,
            "com.google.android.youtube",
            "",
            || "YouTube".into(),
            t,
        )
        .unwrap()
        .0;
        crate::limits::set(
            &conn,
            crate::limits::LimitInput {
                target_type: "app".into(),
                target_id: youtube,
                daily_limit_secs: 60,
                warn_pct: 80,
                action: "block".into(),
                enabled: true,
                reach: None,
                label: None,
                members: None,
                day_secs: None,
                period: None,
            },
            None,
            t,
        )
        .unwrap();
        assert!(block_plan(&conn, t).unwrap().sites.is_empty(), "time left");
        let start = t.date().and_hms_opt(0, 1, 0).unwrap();
        let usage = db::insert_usage(&conn, youtube, start).unwrap();
        db::update_span(
            &conn,
            db::SpanKind::Usage,
            usage,
            start,
            start + chrono::Duration::seconds(120),
        )
        .unwrap();
        assert_eq!(block_plan(&conn, t).unwrap().sites, ["youtube.com"]);

        // A session: named apps add their sites, allow-only's rest adds none.
        db::get_or_create_app(&conn, "com.instagram.android", "", || "Instagram".into(), t)
            .unwrap();
        for (mode, sites) in [
            ("block", &["instagram.com", "youtube.com"][..]),
            ("allow_only", &["youtube.com"][..]),
        ] {
            let p = crate::profiles::Profile {
                id: None,
                name: mode.into(),
                mode: mode.into(),
                categories: vec![],
                apps: vec!["com.instagram.android".into()],
                sites: vec![],
                unblock_on_breaks: false,
                end_early: "allow".into(),
                builtin: false,
            };
            let id = crate::profiles::save(&conn, &p).unwrap();
            let shared = crate::state::Shared::new(false, 300);
            let plan = crate::focus::FocusPlan {
                label: mode.into(),
                focus_mins: 25,
                break_mins: 5,
                long_break_mins: 0,
                rounds: 1,
                profile_id: Some(id),
                mode: "focus".into(),
                subject: None,
                goal_text: None,
                goal_id: None,
                task: None,
                task_title: None,
            };
            crate::focus::start(&conn, &shared, plan, vec![]).unwrap();
            assert_eq!(block_plan(&conn, crate::clock::now()).unwrap().sites, sites);
            crate::focus::stop(&conn, &shared, None).unwrap();
        }
    }

    #[test]
    fn a_session_adds_to_a_schedule_on_the_phone() {
        let conn = db::open_in_memory().unwrap();
        let profile = |name: &str, app: &str, site: &str| {
            let p = crate::profiles::Profile {
                id: None,
                name: name.into(),
                mode: "block".into(),
                categories: vec![],
                apps: vec![app.into()],
                sites: vec![site.into()],
                unblock_on_breaks: false,
                end_early: "allow".into(),
                builtin: false,
            };
            crate::profiles::save(&conn, &p).unwrap()
        };
        let t = Local::now().naive_local();
        for pkg in ["com.a.app", "com.b.app"] {
            db::get_or_create_app(&conn, pkg, "", || pkg.into(), t).unwrap();
        }
        let school = profile("School", "com.a.app", "a.com");
        let lax = profile("Lax", "com.b.app", "b.com");
        let schedule = crate::schedules::Schedule {
            id: String::new(),
            name: "Always".into(),
            start: "00:00".into(),
            end: "23:59".into(),
            days: vec![true; 7],
            profile: crate::profiles::uuid(&conn, school).unwrap(),
            enabled: true,
        };
        let noon = t.date().and_hms_opt(12, 0, 0).unwrap();
        crate::schedules::set(&conn, vec![schedule], None, noon).unwrap();
        let shared = crate::state::Shared::new(false, 300);
        let plan = crate::focus::FocusPlan {
            label: "Quick".into(),
            focus_mins: 25,
            break_mins: 5,
            long_break_mins: 0,
            rounds: 1,
            profile_id: Some(lax),
            mode: "focus".into(),
            subject: None,
            goal_text: None,
            goal_id: None,
            task: None,
            task_title: None,
        };
        crate::focus::start(&conn, &shared, plan, vec![]).unwrap();
        // The session started just now; the schedule runs all day.
        let plan = block_plan(&conn, crate::clock::now()).unwrap();
        let focus = plan.focus.unwrap();
        assert_eq!(focus.packages, ["com.a.app", "com.b.app"]);
        assert_eq!(plan.sites, ["a.com", "b.com"]);
    }

    #[test]
    fn block_plan_has_phone_limits_and_the_focus_session() {
        let conn = db::open_in_memory().unwrap();
        let now = Local::now().naive_local();
        let t = now.date().and_hms_opt(0, 1, 0).unwrap();
        let insta =
            db::get_or_create_app(&conn, "com.instagram.android", "", || "Instagram".into(), t)
                .unwrap()
                .0;
        let code = db::get_or_create_app(&conn, "Code.exe", "", || "VS Code".into(), t)
            .unwrap()
            .0;
        let s = db::insert_usage(&conn, insta, t).unwrap();
        db::update_span(
            &conn,
            db::SpanKind::Usage,
            s,
            t,
            t + chrono::Duration::minutes(20),
        )
        .unwrap();
        let yt = db::get_or_create_website(&conn, "youtube.com", t).unwrap();
        for (kind, id, action, reach) in [
            ("app", insta, "block", "device"),
            ("app", code, "block", "device"), // a computer app: not on the phone
            ("website", yt, "warn_then_block", "all"), // the YouTube app counts
        ] {
            conn.execute(
                "INSERT INTO usage_limits (target_type, target_id, daily_limit_secs, action, reach)
                 VALUES (?1, ?2, 1800, ?3, ?4)",
                rusqlite::params![kind, id, action, reach],
            )
            .unwrap();
        }
        let plan = block_plan(&conn, now).unwrap();
        let got: Vec<(&str, Vec<String>, i64, i64)> = plan
            .limits
            .iter()
            .map(|l| {
                (
                    l.action.as_str(),
                    l.packages.clone(),
                    l.allowed_secs,
                    l.used_secs,
                )
            })
            .collect();
        assert_eq!(
            got,
            [
                (
                    "block",
                    vec!["com.instagram.android".to_string()],
                    1800,
                    1200
                ),
                (
                    "warn_then_block",
                    vec!["com.google.android.youtube".to_string()],
                    1800,
                    0
                ),
            ]
        );
        assert!(plan.focus.is_none());
        assert_eq!(plan.extensions_left, 1);

        // A focus session with Study Mode blocks Instagram (Social Media) on the phone.
        let shared = crate::state::Shared::new(false, 300);
        let study: i64 = conn
            .query_row(
                "SELECT id FROM block_profiles WHERE name = 'Study Mode'",
                [],
                |r| r.get(0),
            )
            .unwrap();
        let st = crate::focus::start(
            &conn,
            &shared,
            crate::focus::FocusPlan {
                label: "Exam prep".into(),
                focus_mins: 25,
                break_mins: 5,
                long_break_mins: 0,
                rounds: 2,
                profile_id: Some(study),
                mode: "focus".into(),
                subject: None,
                goal_text: None,
                goal_id: None,
                task: None,
                task_title: None,
            },
            vec![],
        )
        .unwrap();
        let soc = db::get_or_create_website(&conn, "reddit.com", t).unwrap();
        let social: i64 = conn
            .query_row(
                "SELECT id FROM categories WHERE name = 'Social Media'",
                [],
                |r| r.get(0),
            )
            .unwrap();
        conn.execute(
            "UPDATE websites SET category_id = ?1 WHERE id = ?2",
            rusqlite::params![social, soc],
        )
        .unwrap();
        let plan = block_plan(&conn, now).unwrap();
        assert!(
            plan.sites.contains(&"reddit.com".to_string()),
            "{:?}",
            plan.sites
        );
        let f = plan.focus.expect("focus");
        assert_eq!((f.label.as_str(), f.mode.as_str()), ("Exam prep", "block"));
        assert!(
            f.packages.contains(&"com.instagram.android".to_string()),
            "{:?}",
            f.packages
        );
        assert!(!f.packages.iter().any(|p| p.ends_with(".exe")));
        assert_eq!(f.until, ms(db::parse_time(&st.plan_ends_at).unwrap()));
        crate::focus::stop(&conn, &shared, Some(crate::profiles::STOP_PHRASE)).unwrap();
        assert!(block_plan(&conn, now).unwrap().focus.is_none());
    }

    #[test]
    fn plan_file_is_written_only_when_it_changes() {
        let conn = db::open_in_memory().unwrap();
        let dir =
            std::env::temp_dir().join(format!("ft-blocks-{}", focustrack_sync_proto::new_id()));
        std::fs::create_dir_all(&dir).unwrap();
        let mut last = String::new();
        assert!(write_blocks(&conn, &dir, &mut last).unwrap());
        assert!(!write_blocks(&conn, &dir, &mut last).unwrap());
        let text = std::fs::read_to_string(dir.join("blocks.json")).unwrap();
        assert!(text.contains("\"extensionsLeft\":1"), "{text}");
        let _ = std::fs::remove_dir_all(&dir);
    }

    fn ev(package: &str, kind: i32, secs: i64) -> UsageEvent {
        UsageEvent {
            package: package.into(),
            kind,
            time: 1_800_000_000_000 + secs * 1000,
        }
    }

    fn span(package: &str, from: i64, to: i64) -> Span {
        Span {
            package: package.into(),
            start: 1_800_000_000_000 + from * 1000,
            end: 1_800_000_000_000 + to * 1000,
        }
    }

    #[test]
    fn foreground_spans_from_events() {
        let events = [
            ev("com.whatsapp", kind::ACTIVITY_RESUMED, 0),
            ev("com.whatsapp", kind::ACTIVITY_RESUMED, 30), // another chat screen
            ev("com.whatsapp", kind::ACTIVITY_PAUSED, 60),
            ev("com.google.android.youtube", kind::ACTIVITY_RESUMED, 61),
            ev("com.android.systemui", kind::ACTIVITY_RESUMED, 100), // pulled the shade down
            ev("com.google.android.youtube", kind::ACTIVITY_PAUSED, 600),
            ev("com.instagram.android", kind::ACTIVITY_RESUMED, 700),
            ev("android", kind::SCREEN_NON_INTERACTIVE, 900), // screen off
            ev("com.instagram.android", kind::ACTIVITY_PAUSED, 901),
            ev("com.duolingo", kind::ACTIVITY_RESUMED, 2000), // still open
        ];
        let (spans, open) = spans(&events, &[]);
        assert_eq!(
            spans,
            vec![
                span("com.whatsapp", 0, 60),
                span("com.google.android.youtube", 61, 600),
                span("com.instagram.android", 700, 900),
            ]
        );
        assert_eq!(open, Some(1_800_000_000_000 + 2000 * 1000));
    }

    #[test]
    fn overlapping_imports_never_record_twice() {
        let conn = db::open_in_memory().unwrap();
        let labels = Default::default();
        let base = 1_800_000_000_000;
        let now = base + 3_600_000;
        db::set_setting(&conn, "phone_usage_since", &base.to_string()).unwrap();
        let mut batch = vec![
            ev("com.whatsapp", kind::ACTIVITY_RESUMED, 0),
            ev("com.whatsapp", kind::ACTIVITY_PAUSED, 60),
            ev("com.google.android.youtube", kind::ACTIVITY_RESUMED, 61),
            ev("com.google.android.youtube", kind::ACTIVITY_PAUSED, 300),
            ev("com.duolingo", kind::ACTIVITY_RESUMED, 400), // still open
        ];
        // The app imports first...
        let (n, next, _) = record_events(&conn, &mut batch.clone(), &labels, &[], now).unwrap();
        assert_eq!(n, 2);
        assert_eq!(next, base + 400_000, "resumes at the app still in front");
        // ...then the background job, which read the same events and more.
        batch.push(ev("com.duolingo", kind::ACTIVITY_PAUSED, 500));
        let (n, ..) = record_events(&conn, &mut batch, &labels, &[], now + 1000).unwrap();
        assert_eq!(n, 1, "only Duolingo is new");
        let rows: i64 = conn
            .query_row("SELECT COUNT(*) FROM usage_sessions", [], |r| r.get(0))
            .unwrap();
        assert_eq!(rows, 3);
    }

    /// Unix ms, `mins` after noon on 14 December 2026.
    fn noon(mins: i64) -> i64 {
        let noon = Local.with_ymd_and_hms(2026, 12, 14, 12, 0, 0).unwrap();
        noon.timestamp_millis() + mins * 60_000
    }

    fn used(package: &str, from: i64, to: Option<i64>) -> Vec<UsageEvent> {
        let event = |kind, mins| UsageEvent {
            package: package.into(),
            kind,
            time: noon(mins),
        };
        let mut events = vec![event(kind::ACTIVITY_RESUMED, from)];
        events.extend(to.map(|to| event(kind::ACTIVITY_PAUSED, to)));
        events
    }

    /// A database with a 60-minute break reminder, importing since noon.
    fn reminding() -> Connection {
        let conn = db::open_in_memory().unwrap();
        db::set_setting(&conn, "phone_usage_since", &noon(0).to_string()).unwrap();
        db::set_setting(&conn, "break_reminder_mins", "60").unwrap();
        conn
    }

    /// One run of the background job at `now`, without sync.
    fn reminder(conn: &Connection, mut events: Vec<UsageEvent>, now: i64) -> Option<Notice> {
        let (.., open) =
            record_events(conn, &mut events, &Default::default(), &[], noon(now)).unwrap();
        break_reminder(conn, open, noon(now)).unwrap()
    }

    #[test]
    fn break_reminder_counts_the_app_still_in_front_once_per_stretch() {
        let conn = reminding();
        let mut events = used("a", 0, Some(30));
        events.extend(used("b", 31, None));
        assert_eq!(reminder(&conn, events.clone(), 59), None);
        let n = reminder(&conn, events.clone(), 61).expect("61 minutes");
        assert_eq!(n.title, "Time for a break?");
        assert_eq!(
            n.body,
            "You've been using your phone for 1h 1m without a break."
        );
        assert_eq!(reminder(&conn, events, 75), None, "already sent");
    }

    #[test]
    fn break_reminder_starts_over_after_a_gap() {
        let conn = reminding();
        let mut events = used("a", 0, Some(50));
        events.extend(used("b", 56, None));
        assert_eq!(reminder(&conn, events.clone(), 80), None);
        assert!(reminder(&conn, events, 116).is_some());
    }

    #[test]
    fn a_late_import_of_ended_use_raises_no_break_reminder() {
        assert_eq!(reminder(&reminding(), used("a", 0, Some(90)), 90), None);
        let conn = reminding();
        let mut events = used("a", 0, None);
        events.push(UsageEvent {
            package: "android".into(),
            kind: kind::SCREEN_NON_INTERACTIVE,
            time: noon(90),
        });
        assert_eq!(reminder(&conn, events, 90), None);
    }

    #[test]
    fn no_break_reminder_when_off_or_paused() {
        for (key, value) in [
            ("break_reminder_mins", "0"),
            ("notifications_enabled", "0"),
            ("paused", "1"),
        ] {
            let conn = reminding();
            db::set_setting(&conn, key, value).unwrap();
            assert_eq!(reminder(&conn, used("a", 0, None), 90), None, "{key}");
        }
        // Resumed with the app still open: only the time since counts.
        let conn = reminding();
        crate::pause_log::set_paused(&conn, true, noon(10)).unwrap();
        crate::pause_log::set_paused(&conn, false, noon(40)).unwrap();
        assert_eq!(reminder(&conn, used("a", 0, None), 90), None);
        assert!(reminder(&conn, used("a", 0, None), 101).is_some());
    }

    #[test]
    fn background_run_returns_the_break_reminder() {
        let dir = std::env::temp_dir().join(format!("ft-br-{}", focustrack_sync_proto::new_id()));
        std::fs::create_dir_all(&dir).unwrap();
        let now = Local::now().timestamp_millis();
        {
            let conn = db::open(&dir.join("focustrack.db")).unwrap();
            db::set_setting(&conn, "break_reminder_mins", "1").unwrap();
        }
        // Two minutes in one app; just after midnight only the part since then counts.
        let input = serde_json::json!({ "events": [
            { "package": "a", "kind": kind::ACTIVITY_RESUMED, "time": now - 120_000 },
        ]});
        let r = background_run(&dir, &input.to_string());
        assert_eq!(r.error, None);
        if Local::now().time() > chrono::NaiveTime::from_hms_opt(0, 2, 0).unwrap() {
            let json = serde_json::to_value(&r).unwrap();
            assert_eq!(json["notice"]["title"], "Time for a break?");
        }
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn background_run_imports_without_the_app() {
        let dir = std::env::temp_dir().join(format!("ft-bg-{}", focustrack_sync_proto::new_id()));
        std::fs::create_dir_all(&dir).unwrap();
        let now = Local::now().timestamp_millis();
        let input = serde_json::json!({
            "events": [
                { "package": "com.instagram.android", "kind": kind::ACTIVITY_RESUMED, "time": now - 600_000 },
                { "package": "com.instagram.android", "kind": kind::ACTIVITY_PAUSED, "time": now - 300_000 },
            ],
            "labels": { "com.instagram.android": "Instagram" }
        });
        let r = background_run(&dir, &input.to_string());
        assert_eq!(
            (r.imported, r.synced, r.error.as_deref()),
            (1, false, None),
            "not signed in: no sync"
        );
        let conn = db::open(&dir.join("focustrack.db")).unwrap();
        let name: String = conn
            .query_row("SELECT a.display_name FROM usage_sessions s JOIN applications a ON a.id = s.app_id", [], |r| r.get(0))
            .unwrap();
        assert_eq!(name, "Instagram");
        drop(conn);
        let bad = background_run(&dir, "not json");
        assert!(bad.error.unwrap().starts_with("bad input"));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn home_screen_isnt_app_use_and_brief_gaps_join_up() {
        let home = vec!["com.google.android.apps.nexuslauncher".to_string()];
        let events = [
            // YouTube's splash screen, then its main screen a second later.
            ev("com.google.android.youtube", kind::ACTIVITY_RESUMED, 0),
            ev("com.google.android.youtube", kind::ACTIVITY_PAUSED, 3),
            ev("com.google.android.youtube", kind::ACTIVITY_RESUMED, 4),
            ev("com.google.android.youtube", kind::ACTIVITY_PAUSED, 60),
            // Home screen for 10 s.
            ev(
                "com.google.android.apps.nexuslauncher",
                kind::ACTIVITY_RESUMED,
                60,
            ),
            ev(
                "com.google.android.apps.nexuslauncher",
                kind::ACTIVITY_PAUSED,
                70,
            ),
            ev("com.android.chrome", kind::ACTIVITY_RESUMED, 70),
            ev("com.android.chrome", kind::ACTIVITY_PAUSED, 100),
            ev(
                "com.google.android.apps.nexuslauncher",
                kind::ACTIVITY_RESUMED,
                100,
            ), // back home, stays
        ];
        let (spans, open) = spans(&events, &home);
        assert_eq!(
            spans,
            vec![
                span("com.google.android.youtube", 0, 60),
                span("com.android.chrome", 70, 100)
            ],
            "one YouTube session, no home-screen sessions"
        );
        assert_eq!(open, None, "the home screen isn't left open");
    }

    #[test]
    fn switching_without_a_pause_event_closes_the_previous_app() {
        let events = [
            ev("com.whatsapp", kind::ACTIVITY_RESUMED, 0),
            ev("com.spotify.music", kind::ACTIVITY_RESUMED, 120),
            ev("com.spotify.music", kind::ACTIVITY_PAUSED, 180),
        ];
        let (spans, open) = spans(&events, &[]);
        assert_eq!(
            spans,
            vec![
                span("com.whatsapp", 0, 120),
                span("com.spotify.music", 120, 180)
            ]
        );
        assert_eq!(open, None);
    }

    #[test]
    fn recorded_sessions_get_names_categories_and_split_at_midnight() {
        let conn = db::open_in_memory().unwrap();
        let start = Local
            .with_ymd_and_hms(2026, 11, 18, 23, 50, 0)
            .unwrap()
            .timestamp_millis();
        let s = Span {
            package: "com.google.android.youtube".into(),
            start,
            end: start + 20 * 60_000, // until 00:10
        };
        let labels = [(
            "com.google.android.youtube".to_string(),
            "YouTube".to_string(),
        )]
        .into();
        assert_eq!(record(&conn, &[s], &labels).unwrap(), 2);
        let rows: Vec<(String, i64, String, String)> = conn
            .prepare(
                "SELECT s.day, s.duration_secs, a.display_name, c.name FROM usage_sessions s
                 JOIN applications a ON a.id = s.app_id JOIN categories c ON c.id = a.category_id ORDER BY s.id",
            )
            .unwrap()
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))
            .unwrap()
            .map(Result::unwrap)
            .collect();
        assert_eq!(
            rows,
            vec![
                (
                    "2026-11-18".into(),
                    600,
                    "YouTube".into(),
                    "Entertainment".into()
                ),
                (
                    "2026-11-19".into(),
                    600,
                    "YouTube".into(),
                    "Entertainment".into()
                ),
            ]
        );
    }
}
