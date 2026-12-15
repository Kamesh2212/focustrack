//! Usage limits, break reminders, goal reminders and desktop notifications
//! (SRS 2.5, 2.6, 2.9; improvements doc §2, §3).
//!
//! Every 15 s: compute today's usage for each enabled limit and apply its action:
//!   * `notify`          — notifications at the warning level and at the limit
//!   * `block`           — block as soon as the limit is reached
//!   * `warn_then_block` — warning notification, then a 1-minute heads-up, then block
//!
//! Apps are blocked by `blocker.rs`, websites by the browser extension. A limit
//! can be extended by 15 minutes a few times a day (configurable).

use crate::analytics;
use crate::clock::now;
use crate::db;
use crate::profiles::STOP_PHRASE;
use crate::state::Shared;
use chrono::{Datelike, Duration, NaiveDateTime, NaiveTime};
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::atomic::Ordering;

pub const GRACE_SECS: i64 = 60;
pub const OVERRIDE_SECS: i64 = 15 * 60;
pub const ACTIONS: &[&str] = &["notify", "block", "warn_then_block"];

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS), ts(export))]
pub struct LimitStatus {
    pub id: i64,
    /// `app` | `website`
    pub target_type: String,
    pub target_id: i64,
    pub name: String,
    /// Exe name (apps) or domain (websites).
    pub key: String,
    pub color: String,
    pub daily_limit_secs: i64,
    pub warn_pct: i64,
    /// `notify` | `block` | `warn_then_block`
    pub action: String,
    pub enabled: bool,
    pub used_secs: i64,
    /// Extra time granted by overrides today.
    pub extra_secs: i64,
    pub overrides_used: i64,
    /// App limits: the exe's path (empty if unknown).
    pub path: String,
    /// Launcher limits: the folder whose programs this limit also covers.
    pub scope: Option<String>,
    /// `device`: this device's usage counts; `all`: every synced device's (#70).
    pub reach: String,
    /// With `all`: the part of `used_secs` that came from other devices.
    pub others_secs: i64,
    /// App groups (#6): the group's name, if this limit is a group.
    pub label: Option<String>,
    /// The group's other apps and websites; they count toward this limit and
    /// are blocked with it.
    pub members: Vec<LimitMember>,
    /// #31: the limit as set; `daily_limit_secs` is today's (a weekday's own
    /// limit replaces it).
    pub base_limit_secs: i64,
    /// Seven optional limits, Monday first (`None`: the usual limit).
    pub day_secs: Vec<Option<i64>>,
    /// `day` | `week` (a budget for Monday to Sunday).
    pub period: String,
}

/// An app or website in a limit's group (#6).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct LimitMember {
    /// `app` | `website`
    pub kind: String,
    /// Exe name or Android package (apps), domain (websites); lowercase.
    pub key: String,
}

impl LimitMember {
    pub fn is_app(&self) -> bool {
        self.kind == "app"
    }
}

/// Cleans a group's members: valid kinds and keys only, lowercase, no
/// duplicates, not the limit's own target, at most 50.
pub fn clean_members(
    members: &[LimitMember],
    own: Option<(&str, &str)>,
) -> Result<Vec<LimitMember>, String> {
    let mut out: Vec<LimitMember> = Vec::new();
    for m in members {
        let key = m.key.trim().to_ascii_lowercase();
        let ok = match m.kind.as_str() {
            "app" => !key.is_empty() && key.len() <= 200 && !key.contains(['/', '\\', ' ', ':']),
            "website" => {
                let d = key.trim_start_matches("www.");
                d.len() <= 253
                    && d.contains('.')
                    && d.chars()
                        .all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '-')
                    && !d.starts_with('.')
                    && !d.ends_with('.')
            }
            _ => false,
        };
        if !ok {
            return Err(format!(
                "\"{}\" isn't an app or website FocusTrack can limit",
                m.key.trim()
            ));
        }
        let key = if m.kind == "website" {
            key.trim_start_matches("www.").to_string()
        } else {
            key
        };
        if own.is_some_and(|(k, t)| t == m.kind && k.eq_ignore_ascii_case(&key)) {
            continue;
        }
        let m = LimitMember {
            kind: m.kind.clone(),
            key,
        };
        if !out.contains(&m) {
            out.push(m);
        }
    }
    if out.len() > 50 {
        return Err("A group can have at most 50 apps and websites".into());
    }
    Ok(out)
}

impl LimitStatus {
    /// How the blocker and tracker recognise this limit's processes.
    pub fn target(&self) -> crate::identity::Target {
        crate::identity::Target::new(&self.name, &self.key, Some(&self.path))
    }

    /// The name to show: the group's, or the app's or site's.
    pub fn display_name(&self) -> &str {
        self.label
            .as_deref()
            .filter(|l| !l.trim().is_empty())
            .unwrap_or(&self.name)
    }

    /// Every app this limit covers: its own and its group's (#6).
    pub fn app_targets(&self) -> Vec<crate::identity::Target> {
        let mut out = Vec::new();
        if self.target_type == "app" && !self.key.is_empty() {
            out.push(self.target());
        }
        for m in self.members.iter().filter(|m| m.is_app()) {
            out.push(crate::identity::Target::new(&m.key, &m.key, None));
        }
        out
    }

    /// Every website this limit covers: its own and its group's (#6).
    pub fn site_keys(&self) -> Vec<String> {
        let mut out = Vec::new();
        if self.target_type == "website" && !self.key.is_empty() {
            out.push(self.key.to_ascii_lowercase());
        }
        for m in self.members.iter().filter(|m| !m.is_app()) {
            if !out.contains(&m.key) {
                out.push(m.key.clone());
            }
        }
        out
    }
}

/// The limit for `day` given each weekday's own limit, if any (#31).
pub fn limit_for_day(base: i64, day_secs: &[Option<i64>], day: &str) -> i64 {
    crate::analytics::parse_day(day)
        .ok()
        .and_then(|d| {
            day_secs
                .get(d.weekday().num_days_from_monday() as usize)
                .copied()
                .flatten()
        })
        .unwrap_or(base)
}

/// Checks a weekday plan: seven entries, each blank or 0 to 24 hours.
pub fn clean_day_secs(days: &[Option<i64>]) -> Result<Vec<Option<i64>>, String> {
    if days.is_empty() {
        return Ok(Vec::new());
    }
    if days.len() != 7 {
        return Err("A weekday plan needs seven days".into());
    }
    if days.iter().flatten().any(|s| !(0..=24 * 3600).contains(s)) {
        return Err("Each day's limit must be between 0 and 24 hours".into());
    }
    // All blank: no plan.
    Ok(if days.iter().all(Option::is_none) {
        Vec::new()
    } else {
        days.to_vec()
    })
}

/// The Monday of `day`'s week (weekly budgets, #31).
pub fn week_start(day: &str) -> String {
    crate::analytics::parse_day(day)
        .map(|d| {
            (d - chrono::Duration::days(d.weekday().num_days_from_monday() as i64))
                .format(crate::db::DAY_FMT)
                .to_string()
        })
        .unwrap_or_else(|_| day.to_string())
}

impl LimitStatus {
    pub fn weekly(&self) -> bool {
        self.period == "week"
    }
    pub fn allowed_secs(&self) -> i64 {
        self.daily_limit_secs + self.extra_secs
    }
    pub fn exceeded(&self) -> bool {
        self.used_secs >= self.allowed_secs()
    }
    pub fn warned(&self) -> bool {
        self.used_secs * 100 >= self.allowed_secs() * self.warn_pct
    }
    pub fn blocks(&self) -> bool {
        self.action != "notify"
    }
    /// Today's (or the week's) usage has reached the limit itself, extra time
    /// or not: loosening it takes the stop phrase.
    pub fn locks(&self) -> bool {
        self.enabled && self.blocks() && self.used_secs >= self.daily_limit_secs
    }
}

/// All limits with their usage on `day` (also for past days: streaks, #34).
pub fn limit_status(conn: &Connection, day: &str) -> rusqlite::Result<Vec<LimitStatus>> {
    limit_status_days(conn, day, None)
}

/// Limits right now. After a clock change, usage keeps counting against the
/// real day (#11).
pub fn current_status(conn: &Connection, now: NaiveDateTime) -> rusqlite::Result<Vec<LimitStatus>> {
    let (day, extra) = crate::clock::limit_days(conn, now)?;
    limit_status_days(conn, &day, extra.as_deref())
}

/// Limit status for `day`; usage recorded under `extra` counts too.
fn limit_status_days(
    conn: &Connection,
    day: &str,
    extra: Option<&str>,
) -> rusqlite::Result<Vec<LimitStatus>> {
    let also = extra.unwrap_or(day);
    let mut stmt = conn.prepare(
        "SELECT l.id, l.target_type, l.target_id,
                COALESCE(a.display_name, w.domain, '(removed)'),
                COALESCE(a.exe_name, w.domain, ''),
                COALESCE(ca.color, cw.color, '#94a3b8'),
                l.daily_limit_secs, l.warn_pct, l.action, l.enabled,
                COALESCE(o.extra_secs, 0), COALESCE(o.count, 0), COALESCE(a.exe_path, ''), l.reach,
                l.label, l.members, l.day_secs, l.period
         FROM usage_limits l
         LEFT JOIN applications a ON l.target_type = 'app' AND a.id = l.target_id
         LEFT JOIN categories ca ON ca.id = a.category_id
         LEFT JOIN websites w ON l.target_type = 'website' AND w.id = l.target_id
         LEFT JOIN categories cw ON cw.id = w.category_id
         LEFT JOIN limit_overrides o ON o.limit_id = l.id AND o.day = ?1
         ORDER BY l.id",
    )?;
    let rows = stmt.query_map(params![day], |r| {
        Ok(LimitStatus {
            id: r.get(0)?,
            target_type: r.get(1)?,
            target_id: r.get(2)?,
            name: r.get(3)?,
            key: r.get(4)?,
            color: r.get(5)?,
            daily_limit_secs: r.get(6)?,
            warn_pct: r.get(7)?,
            action: r.get(8)?,
            enabled: r.get::<_, i64>(9)? != 0,
            used_secs: 0,
            extra_secs: r.get(10)?,
            overrides_used: r.get(11)?,
            path: r.get(12)?,
            scope: None,
            reach: r.get(13)?,
            others_secs: 0,
            label: r.get(14)?,
            members: serde_json::from_str(&r.get::<_, String>(15)?).unwrap_or_default(),
            base_limit_secs: r.get(6)?,
            day_secs: serde_json::from_str(&r.get::<_, String>(16)?).unwrap_or_default(),
            period: r.get(17)?,
        })
    })?;
    let mut out: Vec<LimitStatus> = rows.collect::<Result<_, _>>()?;
    for l in &mut out {
        // #31: today's own limit, or the whole week's usage for a weekly budget.
        let from = if l.weekly() {
            week_start(day)
        } else {
            l.daily_limit_secs = limit_for_day(l.base_limit_secs, &l.day_secs, day);
            day.to_string()
        };
        // Launcher limits also count every program installed under the
        // launcher's folder (HoYoPlay's launcher.exe → GenshinImpact.exe) (#5).
        if l.target_type == "app" {
            l.scope = crate::identity::scope_dir(&l.key, &l.path);
        }
        let all = l.reach == "all";
        l.used_secs = used_secs(conn, l, &from, day, also, all)?;
        if all {
            l.others_secs = l.used_secs - used_secs(conn, l, &from, day, also, false)?;
        }
    }
    Ok(out)
}

/// Seconds counted toward a limit from `from` to `day` (one day, or the week
/// so far): this device's usage, or every synced device's (`all`, #70).
fn used_secs(
    conn: &Connection,
    l: &LimitStatus,
    from: &str,
    day: &str,
    also: &str,
    all: bool,
) -> rusqlite::Result<i64> {
    let own = "(SELECT value FROM user_settings WHERE key = 'device_id')";
    // The group's other apps and websites count too (#6), except an app the
    // limit already counts (a site limit across devices counts the site's
    // phone app: Instagram for instagram.com).
    let already: Vec<String> = if l.target_type == "website" && all {
        crate::categories::apps_for_site(&l.key)
            .into_iter()
            .map(str::to_string)
            .collect()
    } else {
        Vec::new()
    };
    let mut group = 0i64;
    for m in l
        .members
        .iter()
        .filter(|m| !(m.is_app() && already.contains(&m.key)))
    {
        group += if m.is_app() {
            conn.query_row(
                &format!(
                    "SELECT COALESCE(SUM(s.duration_secs), 0) FROM usage_sessions s
                     JOIN applications a ON a.id = s.app_id
                     WHERE (s.day BETWEEN ?5 AND ?1 OR s.day = ?2) AND (?4 OR s.device_id = {own}) AND lower(a.exe_name) = ?3"
                ),
                params![day, also, m.key, all, from],
                |r| r.get::<_, i64>(0),
            )?
        } else {
            conn.query_row(
                &format!(
                    "SELECT COALESCE(SUM(s.duration_secs), 0) FROM website_sessions s
                     JOIN websites w ON w.id = s.website_id
                     WHERE (s.day BETWEEN ?5 AND ?1 OR s.day = ?2) AND (?4 OR s.device_id = {own})
                       AND (w.domain = ?3 OR w.domain LIKE '%.' || ?3)"
                ),
                params![day, also, m.key, all, from],
                |r| r.get::<_, i64>(0),
            )?
        };
    }
    Ok(group + own_target_secs(conn, l, from, day, also, all)?)
}

/// Seconds on the limit's own app or website.
fn own_target_secs(
    conn: &Connection,
    l: &LimitStatus,
    from: &str,
    day: &str,
    also: &str,
    all: bool,
) -> rusqlite::Result<i64> {
    let own = "(SELECT value FROM user_settings WHERE key = 'device_id')";
    if l.target_type == "app" {
        return conn.query_row(
            &format!(
                "SELECT COALESCE(SUM(s.duration_secs), 0) FROM usage_sessions s
                 JOIN applications a ON a.id = s.app_id
                 WHERE (s.day BETWEEN ?6 AND ?1 OR s.day = ?2) AND (?5 OR s.device_id = {own})
                   AND (s.app_id = ?3 OR (?4 IS NOT NULL AND instr(lower(COALESCE(a.exe_path, '')), ?4) = 1))"
            ),
            params![day, also, l.target_id, l.scope, all, from],
            |r| r.get(0),
        );
    }
    // A limit on youtube.com also counts m.youtube.com (#8).
    let mut secs: i64 = conn.query_row(
        &format!(
            "SELECT COALESCE(SUM(s.duration_secs), 0) FROM website_sessions s
             JOIN websites w ON w.id = s.website_id
             WHERE (s.day BETWEEN ?5 AND ?1 OR s.day = ?2) AND (?4 OR s.device_id = {own})
               AND (w.domain = ?3 OR w.domain LIKE '%.' || ?3)"
        ),
        params![day, also, l.key, all, from],
        |r| r.get(0),
    )?;
    // Across devices, the site's phone app counts too (the YouTube app for youtube.com).
    if all {
        for pkg in crate::categories::apps_for_site(&l.key) {
            secs += conn.query_row::<i64, _, _>(
                "SELECT COALESCE(SUM(s.duration_secs), 0) FROM usage_sessions s
                 JOIN applications a ON a.id = s.app_id
                 WHERE (s.day BETWEEN ?4 AND ?1 OR s.day = ?2) AND lower(a.exe_name) = ?3",
                params![day, also, pkg, from],
                |r| r.get(0),
            )?;
        }
    }
    Ok(secs)
}

/// Extends a limit by 15 minutes for today, if overrides remain.
pub fn override_limit(conn: &Connection, id: i64, day: &str, per_day: i64) -> Result<(), String> {
    let used = overrides_used(conn, day)?;
    if used >= per_day {
        return Err(if per_day == 0 {
            "Extending limits is turned off in Settings".into()
        } else {
            format!(
                "You've used all {per_day} extension{} for today",
                if per_day == 1 { "" } else { "s" }
            )
        });
    }
    conn.execute(
        "INSERT INTO limit_overrides (limit_id, day, extra_secs, count) VALUES (?1, ?2, ?3, 1)
         ON CONFLICT(limit_id, day) DO UPDATE SET extra_secs = extra_secs + ?3, count = count + 1",
        params![id, day, OVERRIDE_SECS],
    )
    .map_err(|e| e.to_string())?;
    // Allow the "reached" notification and grace period to happen again.
    conn.execute(
        "DELETE FROM sent_notifications WHERE key LIKE ?1 AND day = ?2",
        params![format!("limit:{id}:%"), day],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

/// How many 15-minute extensions were used on `day`, over all limits.
pub fn overrides_used(conn: &Connection, day: &str) -> Result<i64, String> {
    conn.query_row(
        "SELECT COALESCE(SUM(count), 0) FROM limit_overrides WHERE day = ?1",
        params![day],
        |r| r.get(0),
    )
    .map_err(|e| e.to_string())
}

/// Extensions left today and the number allowed per day (Settings).
pub fn extensions_left(conn: &Connection, now: NaiveDateTime) -> Result<(i64, i64), String> {
    let day = crate::clock::limit_day(conn, now).map_err(|e| e.to_string())?;
    let per_day = db::load_settings(conn)
        .map_err(|e| e.to_string())?
        .overrides_per_day;
    Ok(((per_day - overrides_used(conn, &day)?).max(0), per_day))
}

/// Adds 15 minutes to limit `id` for today (the app's button and the blocked
/// page's, #125) and unblocks it right away rather than waiting for the next
/// limits check. Returns the extensions left today.
pub fn extend(
    conn: &Connection,
    shared: &Shared,
    id: i64,
    now: NaiveDateTime,
) -> Result<i64, String> {
    let day = crate::clock::limit_day(conn, now).map_err(|e| e.to_string())?;
    let per_day = db::load_settings(conn)
        .map_err(|e| e.to_string())?
        .overrides_per_day;
    override_limit(conn, id, &day, per_day)?;
    if let Some(k) = target_key(conn, id).map_err(|e| e.to_string())? {
        // The limit's own app or site and its group's (#6).
        let group = current_status(conn, now)
            .ok()
            .and_then(|all| all.into_iter().find(|l| l.id == id));
        let mut apps: Vec<String> = vec![k.to_ascii_lowercase()];
        let mut sites: Vec<String> = vec![k.to_ascii_lowercase()];
        if let Some(l) = group {
            apps.extend(l.app_targets().into_iter().map(|t| t.exe));
            sites.extend(l.site_keys());
        }
        if let Ok(mut b) = shared.app_blocks.lock() {
            b.limit.retain(|(t, _)| !apps.contains(&t.exe));
        }
        if let Ok(mut b) = shared.blocklist.lock() {
            b.retain(|d| !sites.contains(d));
        }
    }
    Ok((per_day - overrides_used(conn, &day)?).max(0))
}

/// The blocking limit that covers a website: its own site or a group member,
/// or a parent domain of either. A used-up one wins (#125).
pub fn limit_for_site<'a>(all: &'a [LimitStatus], domain: &str) -> Option<&'a LimitStatus> {
    let domain = domain.to_ascii_lowercase();
    let covers = |l: &&LimitStatus| {
        l.enabled
            && l.blocks()
            && l.site_keys()
                .iter()
                .any(|k| domain == *k || domain.ends_with(&format!(".{k}")))
    };
    let mut hits = all.iter().filter(covers);
    let first = hits.clone().next();
    hits.find(|l| l.exceeded()).or(first)
}

/// When each blocking limit starts being enforced: immediately for `block`,
/// after a one-minute heads-up for `warn_then_block`.
pub fn enforcement_times(
    limits: &[LimitStatus],
    first_reached: &mut HashMap<(i64, i64), NaiveDateTime>,
    now: NaiveDateTime,
) -> Vec<(LimitStatus, NaiveDateTime)> {
    let mut out = Vec::new();
    for l in limits.iter().filter(|l| l.enabled && l.blocks()) {
        let key = (l.id, l.extra_secs);
        if !l.exceeded() {
            first_reached.remove(&key);
            continue;
        }
        let reached = *first_reached.entry(key).or_insert(now);
        let from = if l.action == "warn_then_block" {
            reached + Duration::seconds(GRACE_SECS)
        } else {
            reached
        };
        out.push((l.clone(), from));
    }
    out
}

#[derive(Debug, Clone, PartialEq, serde::Serialize)]
pub struct Notice {
    pub key: String,
    pub title: String,
    pub body: String,
}

fn fmt(secs: i64) -> String {
    let (h, m) = (secs / 3600, (secs % 3600) / 60);
    match (h, m) {
        (0, m) => format!("{m}m"),
        (h, 0) => format!("{h}h"),
        (h, m) => format!("{h}h {m}m"),
    }
}

/// The notification each limit currently calls for.
pub fn limit_notices(limits: &[LimitStatus]) -> Vec<Notice> {
    let mut out = Vec::new();
    for l in limits
        .iter()
        .filter(|l| l.enabled && l.daily_limit_secs > 0)
    {
        let kind = if !l.members.is_empty() {
            "group's apps and sites"
        } else if l.target_type == "app" {
            "app"
        } else {
            "site"
        };
        let (period, today, until) = if l.weekly() {
            ("Weekly", "this week", "Monday")
        } else {
            ("Daily", "today", "tomorrow")
        };
        if l.exceeded() {
            let (title, body) = match l.action.as_str() {
                "notify" => (
                    format!("{period} limit reached: {}", l.display_name()),
                    format!("You've used your {} limit for {} {today}.", fmt(l.allowed_secs()), l.display_name()),
                ),
                "warn_then_block" => (
                    format!("{} closes in 1 minute", l.display_name()),
                    format!("You've reached your {} limit. Save your work — the {kind} will be blocked until {until}.", fmt(l.allowed_secs())),
                ),
                _ => (
                    format!("{} is blocked {}", l.display_name(), if l.weekly() { "until Monday" } else { "for today" }),
                    format!("You've reached your {} limit for {}.", fmt(l.allowed_secs()), l.display_name()),
                ),
            };
            out.push(Notice {
                key: format!("limit:{}:exceeded", l.id),
                title,
                body,
            });
        } else if l.warned() {
            out.push(Notice {
                key: format!("limit:{}:warn", l.id),
                title: format!("{}% of your {} limit", l.warn_pct, l.display_name()),
                body: format!(
                    "{} used of {} {today} — {} left.",
                    fmt(l.used_secs),
                    fmt(l.allowed_secs()),
                    fmt(l.allowed_secs() - l.used_secs)
                ),
            });
        }
    }
    out
}

/// "You've been using your phone for 2h" once per continuous session.
pub fn break_notice(
    spans: &[(NaiveDateTime, NaiveDateTime)],
    now: NaiveDateTime,
    reminder_mins: u64,
    device: &str,
) -> Option<Notice> {
    if reminder_mins == 0 || spans.is_empty() {
        return None;
    }
    let mut start = spans.last()?.0;
    let end = spans.iter().map(|s| s.1).max()?;
    for w in spans.windows(2).rev() {
        if (w[1].0 - w[0].1).num_seconds() > analytics::SESSION_GAP_SECS {
            break;
        }
        start = w[0].0;
    }
    let ongoing = (now - end).num_seconds() <= 90;
    let length = (end - start).num_seconds();
    if !ongoing || length < reminder_mins as i64 * 60 {
        return None;
    }
    Some(Notice {
        key: format!("break:{}", db::fmt_time(start)),
        title: "Time for a break?".into(),
        body: format!(
            "You've been using your {device} for {} without a break.",
            fmt(length)
        ),
    })
}

/// Evening reminder listing goals that aren't done yet.
pub fn goal_reminder(
    goals: &[crate::goals::GoalStatus],
    now: NaiveDateTime,
    at: &str,
) -> Option<Notice> {
    let time = NaiveTime::parse_from_str(at, "%H:%M").ok()?;
    if now.time() < time {
        return None;
    }
    let pending: Vec<&str> = goals
        .iter()
        .filter(|g| g.enabled && g.state == "in_progress")
        .map(|g| g.label.as_str())
        .collect();
    if pending.is_empty() {
        return None;
    }
    let shown = pending
        .iter()
        .take(3)
        .copied()
        .collect::<Vec<_>>()
        .join(" · ");
    let more = if pending.len() > 3 {
        format!(" and {} more", pending.len() - 3)
    } else {
        String::new()
    };
    Some(Notice {
        key: "goals:reminder".into(),
        title: format!(
            "{} goal{} left today",
            pending.len(),
            if pending.len() == 1 { "" } else { "s" }
        ),
        body: format!("{shown}{more}"),
    })
}

/// Applies the limits (block lists) and sends the reminders that are due.
pub fn check(
    conn: &Connection,
    app: &tauri::AppHandle,
    shared: &Shared,
    first_reached: &mut HashMap<(i64, i64), NaiveDateTime>,
) -> rusqlite::Result<()> {
    let now = now();
    let (day, extra) = crate::clock::limit_days(conn, now)?;
    let limits = limit_status_days(conn, &day, extra.as_deref())?;

    // Groups (#6): every app and site of a limit counts and is blocked with it.
    if let Ok(mut l) = shared.limited.lock() {
        *l = limits
            .iter()
            .filter(|l| l.enabled)
            .flat_map(LimitStatus::site_keys)
            .collect();
    }
    if let Ok(mut l) = shared.limited_apps.lock() {
        *l = limits
            .iter()
            .filter(|l| l.enabled)
            .flat_map(LimitStatus::app_targets)
            .collect();
    }

    // Blocking applies even when notifications are off.
    let enforced = enforcement_times(&limits, first_reached, now);
    if let Ok(mut b) = shared.blocklist.lock() {
        *b = enforced
            .iter()
            .filter(|(_, from)| now >= *from)
            .flat_map(|(l, _)| l.site_keys())
            .collect();
    }
    if let Ok(mut b) = shared.app_blocks.lock() {
        b.limit = enforced
            .iter()
            .flat_map(|(l, from)| l.app_targets().into_iter().map(move |t| (t, *from)))
            .filter(|(t, _)| !crate::identity::is_protected_name(&t.exe))
            .collect();
    }

    if !shared.notifications_enabled.load(Ordering::SeqCst) {
        return Ok(());
    }
    let mut notices = limit_notices(&limits);
    // Paused: limits still apply (and notify); other reminders wait.
    if shared.paused.load(Ordering::SeqCst) {
        for n in notices {
            if db::mark_notified(conn, &n.key, &day)? {
                crate::notify::send(app, &n.title, &n.body);
            }
        }
        return Ok(());
    }
    // Goal notifications go to one device only, whichever gets there first (#72).
    let goals = crate::goals::goal_status(conn, &day)?;
    let mut once: Vec<(Notice, String)> = Vec::new();
    for g in &goals {
        if let Some((key, title, body)) = crate::goals::goal_notice(g) {
            let shared = key.replacen(&format!("goal:{}:", g.id), &format!("goal:{}:", g.uuid), 1);
            once.push((Notice { key, title, body }, shared));
        }
    }
    let settings = db::load_settings(conn)?;
    if let Some(n) = goal_reminder(&goals, now, &settings.goal_reminder) {
        let shared = n.key.clone();
        once.push((n, shared));
    }
    for (n, shared) in once {
        if db::mark_notified_everywhere(conn, &n.key, &shared, &day)? {
            crate::notify::send(app, &n.title, &n.body);
        }
    }
    // This computer's break reminder. The phone's comes from its background
    // job (`phone::background_run`), which also sees the app still in front.
    if cfg!(desktop) {
        let spans = analytics::own_active_spans(conn, &day, &day)?;
        notices.extend(break_notice(
            &spans,
            now,
            shared.break_reminder_mins.load(Ordering::SeqCst),
            "computer",
        ));
    }
    for n in notices {
        if db::mark_notified(conn, &n.key, &day)? {
            crate::notify::send(app, &n.title, &n.body);
        }
    }
    Ok(())
}

/// A limit as the user sets it, checked by [`save`].
pub struct LimitInput {
    /// `app` | `website`
    pub target_type: String,
    pub target_id: i64,
    pub daily_limit_secs: i64,
    pub warn_pct: i64,
    pub action: String,
    pub enabled: bool,
    /// `device` (default) | `all`
    pub reach: Option<String>,
    /// App groups (#6): the group's name.
    pub label: Option<String>,
    /// App groups (#6): the group's other apps and websites; None keeps them.
    pub members: Option<Vec<LimitMember>>,
    /// #31: seconds per weekday; None keeps them.
    pub day_secs: Option<Vec<Option<i64>>>,
    /// #31: `day` | `week`; None keeps it.
    pub period: Option<String>,
}

// ---------------------------------------------------------------- limit lock
//
// While a limit is used up, whatever would open it again takes the stop phrase.
// Nothing is ever refused with the phrase, and tightening never needs it.
// Changes that arrive by sync don't come through here.

fn has_phrase(phrase: Option<&str>) -> bool {
    phrase.is_some_and(|p| p.trim().eq_ignore_ascii_case(STOP_PHRASE))
}

fn refusal(limit: &LimitStatus) -> String {
    let name = limit.label.as_deref().unwrap_or(&limit.name);
    format!("{name} is used up for now. Type \"{STOP_PHRASE}\" to do this anyway")
}

/// For changes that would open any used-up limit: turning website blocking off,
/// deleting all data, raising the daily extensions.
pub fn check_lock(
    conn: &Connection,
    phrase: Option<&str>,
    now: NaiveDateTime,
) -> Result<(), String> {
    if has_phrase(phrase) {
        return Ok(());
    }
    let all = current_status(conn, now).map_err(|e| e.to_string())?;
    all.iter()
        .find(|l| l.locks())
        .map_or(Ok(()), |l| Err(refusal(l)))
}

/// Whether saving `new` over `old` would let more through.
fn loosens(old: &LimitStatus, new: &LimitInput) -> bool {
    let period = new.period.as_deref().filter(|p| !p.is_empty());
    let days = match &new.day_secs {
        Some(d) => clean_day_secs(d).unwrap_or_default(),
        None => old.day_secs.clone(),
    };
    // A weekday's own limit counts only for daily limits.
    let on = |days: &[Option<i64>], base: i64, i: usize| {
        let own = days.get(i).copied().flatten().filter(|_| !old.weekly());
        own.unwrap_or(base)
    };
    let dropped_member = new.members.as_ref().is_some_and(|m| {
        let kept = clean_members(m, None).unwrap_or_default();
        old.members.iter().any(|x| !kept.contains(x))
    });
    !new.enabled
        || new.action == "notify"
        || (old.reach == "all" && new.reach.as_deref() != Some("all"))
        // Either way: a new period starts counting from somewhere else.
        || period.is_some_and(|p| p != old.period)
        || (0..7).any(|i| {
            on(&days, new.daily_limit_secs, i) > on(&old.day_secs, old.base_limit_secs, i)
        })
        || dropped_member
}

/// Creates or updates a limit; loosening a used-up one takes the phrase.
pub fn set(
    conn: &Connection,
    limit: LimitInput,
    phrase: Option<&str>,
    now: NaiveDateTime,
) -> Result<(), String> {
    if !has_phrase(phrase) {
        let all = current_status(conn, now).map_err(|e| e.to_string())?;
        let old = all
            .iter()
            .find(|l| l.target_type == limit.target_type && l.target_id == limit.target_id);
        if let Some(old) = old.filter(|l| l.locks() && loosens(l, &limit)) {
            return Err(refusal(old));
        }
    }
    save(conn, limit)
}

/// Deletes a limit; a used-up one takes the phrase.
pub fn remove(
    conn: &Connection,
    id: i64,
    phrase: Option<&str>,
    now: NaiveDateTime,
) -> Result<(), String> {
    if !has_phrase(phrase) {
        let all = current_status(conn, now).map_err(|e| e.to_string())?;
        if let Some(l) = all.iter().find(|l| l.id == id && l.locks()) {
            return Err(refusal(l));
        }
    }
    delete(conn, id).map_err(|e| e.to_string())
}

/// Sets how many extensions a day are allowed; more than before takes the
/// phrase while a limit is used up.
pub fn set_overrides_per_day(
    conn: &Connection,
    count: i64,
    phrase: Option<&str>,
    now: NaiveDateTime,
) -> Result<(), String> {
    if !(0..=5).contains(&count) {
        return Err("Choose between 0 and 5".into());
    }
    let current = db::load_settings(conn)
        .map_err(|e| e.to_string())?
        .overrides_per_day;
    if count > current {
        check_lock(conn, phrase, now)?;
    }
    db::set_setting(conn, "overrides_per_day", &count.to_string()).map_err(|e| e.to_string())
}

/// Checks a limit and creates or updates it (one per app or website).
fn save(conn: &Connection, limit: LimitInput) -> Result<(), String> {
    let LimitInput {
        target_type,
        target_id,
        daily_limit_secs,
        warn_pct,
        action,
        enabled,
        reach,
        label,
        members,
        day_secs,
        period,
    } = limit;
    let reach = reach.unwrap_or_else(|| "device".into());
    // #31: a limit per weekday, or a weekly budget. Not given (an older
    // caller): they stay as they are.
    let period = period.filter(|p| !p.is_empty());
    if period.as_deref().is_some_and(|p| p != "day" && p != "week") {
        return Err("A limit is per day or per week".into());
    }
    let day_secs = day_secs
        .map(|d| clean_day_secs(&d))
        .transpose()?
        .map(|d| serde_json::to_string(&d).unwrap_or_else(|_| "[]".into()));
    let max = if period.as_deref() == Some("week") {
        7 * 24 * 3600
    } else {
        24 * 3600
    };
    // App groups (#6): a name and the group's other apps and websites.
    let label = label
        .map(|l| l.trim().to_string())
        .filter(|l| !l.is_empty());
    if label.as_ref().is_some_and(|l| l.chars().count() > 60) {
        return Err("A group name can be at most 60 characters".into());
    }
    if reach != "device" && reach != "all" {
        return Err("A limit applies to this device or all devices".into());
    }
    if !ACTIONS.contains(&action.as_str()) {
        return Err(format!("unknown limit action: {action}"));
    }
    if target_type != "app" && target_type != "website" {
        return Err("target must be an app or a website".into());
    }
    if !(60..=max).contains(&daily_limit_secs) {
        return Err(if max > 24 * 3600 {
            "A weekly limit must be between 1 minute and 168 hours".into()
        } else {
            "Limit must be between 1 minute and 24 hours".into()
        });
    }
    if !(10..=99).contains(&warn_pct) {
        return Err("Warning must be between 10% and 99%".into());
    }
    let own_key: String = conn
        .query_row(
            "SELECT COALESCE((SELECT exe_name FROM applications WHERE ?1 = 'app' AND id = ?2),
                             (SELECT domain FROM websites WHERE ?1 = 'website' AND id = ?2), '')",
            params![target_type, target_id],
            |r| r.get(0),
        )
        .map_err(|e| e.to_string())?;
    // Not given (an older caller): the group stays as it is.
    let members = members
        .map(|m| clean_members(&m, Some((own_key.as_str(), target_type.as_str()))))
        .transpose()?
        .map(|m| serde_json::to_string(&m).unwrap_or_else(|_| "[]".into()));
    conn.execute(
        "INSERT INTO usage_limits (target_type, target_id, daily_limit_secs, warn_pct, block, action, enabled, reach,
             label, members, day_secs, period)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, COALESCE(?10, '[]'), COALESCE(?11, '[]'), COALESCE(?12, 'day'))
         ON CONFLICT(target_type, target_id) DO UPDATE SET
           daily_limit_secs = excluded.daily_limit_secs, warn_pct = excluded.warn_pct,
           block = excluded.block, action = excluded.action, enabled = excluded.enabled,
           reach = excluded.reach, label = excluded.label,
           members = COALESCE(?10, usage_limits.members),
           day_secs = COALESCE(?11, usage_limits.day_secs),
           period = COALESCE(?12, usage_limits.period)",
        params![target_type, target_id, daily_limit_secs, warn_pct, action != "notify", action, enabled, reach, label, members, day_secs, period],
    )
    .map_err(|e| e.to_string())?;
    let id: i64 = conn
        .query_row(
            "SELECT id FROM usage_limits WHERE target_type = ?1 AND target_id = ?2",
            params![target_type, target_id],
            |r| r.get(0),
        )
        .map_err(|e| e.to_string())?;
    // A changed limit may need to warn again today.
    db::clear_limit_notifications(conn, id).map_err(|e| e.to_string())
}

fn delete(conn: &Connection, id: i64) -> rusqlite::Result<()> {
    conn.execute("DELETE FROM usage_limits WHERE id = ?1", params![id])?;
    db::clear_limit_notifications(conn, id)
}

/// The exe name or domain a limit is for.
pub fn target_key(conn: &Connection, id: i64) -> rusqlite::Result<Option<String>> {
    conn.query_row(
        "SELECT COALESCE(a.exe_name, w.domain) FROM usage_limits l
         LEFT JOIN applications a ON l.target_type = 'app' AND a.id = l.target_id
         LEFT JOIN websites w ON l.target_type = 'website' AND w.id = l.target_id WHERE l.id = ?1",
        params![id],
        |r| r.get(0),
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::NaiveDate;

    fn at(h: u32, m: u32) -> NaiveDateTime {
        NaiveDate::from_ymd_opt(2026, 11, 18)
            .unwrap()
            .and_hms_opt(h, m, 0)
            .unwrap()
    }

    fn limit(kind: &str, used: i64, limit: i64, action: &str) -> LimitStatus {
        LimitStatus {
            id: 7,
            target_type: kind.into(),
            target_id: 1,
            name: "youtube.com".into(),
            key: "youtube.com".into(),
            color: String::new(),
            daily_limit_secs: limit,
            warn_pct: 80,
            action: action.into(),
            enabled: true,
            used_secs: used,
            extra_secs: 0,
            overrides_used: 0,
            path: String::new(),
            scope: None,
            reach: "device".into(),
            others_secs: 0,
            label: None,
            members: Vec::new(),
            base_limit_secs: limit,
            day_secs: Vec::new(),
            period: "day".into(),
        }
    }

    #[test]
    fn weekdays_can_have_their_own_limit_and_weeks_a_budget() {
        use crate::db::{self, SpanKind};
        let conn = db::open_in_memory().unwrap();
        let (game, _) =
            db::get_or_create_app(&conn, "game.exe", "", || "Game".into(), at(9, 0)).unwrap();
        let play = |day: u32, mins: i64| {
            let t = chrono::NaiveDate::from_ymd_opt(2026, 11, day)
                .unwrap()
                .and_hms_opt(18, 0, 0)
                .unwrap();
            let id = db::insert_usage(&conn, game, t).unwrap();
            db::update_span(&conn, SpanKind::Usage, id, t, t + Duration::minutes(mins)).unwrap();
        };
        // 2026-11-23 is a Monday. An hour a day, but none on Wednesdays and two
        // on Saturdays.
        let mut plan = vec![None; 7];
        plan[2] = Some(0);
        plan[5] = Some(7200);
        conn.execute(
            "INSERT INTO usage_limits (target_type, target_id, daily_limit_secs, action, day_secs)
             VALUES ('app', ?1, 3600, 'block', ?2)",
            params![game, serde_json::to_string(&plan).unwrap()],
        )
        .unwrap();
        let on = |day: &str| limit_status(&conn, day).unwrap().remove(0);
        assert_eq!(on("2026-11-23").daily_limit_secs, 3600);
        assert_eq!(on("2026-11-25").daily_limit_secs, 0);
        assert!(on("2026-11-25").exceeded(), "not at all on Wednesdays");
        assert_eq!(on("2026-11-28").daily_limit_secs, 7200);
        assert_eq!(on("2026-11-28").base_limit_secs, 3600);

        // A weekly budget of 5 hours counts Monday to today, not last week.
        play(22, 300); // Sunday of the week before
        play(23, 60);
        play(24, 90);
        play(26, 120);
        conn.execute(
            "UPDATE usage_limits SET period = 'week', daily_limit_secs = 18000",
            [],
        )
        .unwrap();
        let thu = on("2026-11-26");
        assert_eq!(thu.used_secs, (60 + 90 + 120) * 60);
        assert_eq!(
            thu.daily_limit_secs, 18000,
            "weekday limits don't apply to a week"
        );
        assert!(!thu.exceeded());
        play(27, 31);
        assert!(on("2026-11-27").exceeded());
        assert_eq!(on("2026-11-30").used_secs, 0, "a new week");
        let n = limit_notices(&[on("2026-11-27")]);
        assert!(n[0].title.contains("until Monday"), "{}", n[0].title);

        assert!(clean_day_secs(&[Some(3600); 6]).is_err());
        assert!(clean_day_secs(&[Some(-1), None, None, None, None, None, None]).is_err());
        assert_eq!(
            clean_day_secs(&[None; 7]).unwrap(),
            Vec::<Option<i64>>::new()
        );
        assert_eq!(week_start("2026-11-29"), "2026-11-23");
        assert_eq!(week_start("2026-11-23"), "2026-11-23");
    }

    #[test]
    fn notices_follow_the_action() {
        assert!(limit_notices(&[limit("website", 2000, 3600, "notify")]).is_empty());
        let warn = limit_notices(&[limit("website", 2900, 3600, "notify")]);
        assert_eq!(warn[0].key, "limit:7:warn");
        assert!(warn[0].body.contains("48m used of 1h"), "{}", warn[0].body);
        // "Warn me at" applies to every action, including "block at the limit".
        assert_eq!(
            limit_notices(&[limit("website", 2900, 3600, "block")])[0].key,
            "limit:7:warn"
        );
        assert_eq!(
            limit_notices(&[limit("app", 2900, 3600, "warn_then_block")])[0].key,
            "limit:7:warn"
        );
        let over = limit_notices(&[limit("app", 3600, 3600, "warn_then_block")]);
        assert!(over[0].title.contains("closes in 1 minute"));
        assert!(limit_notices(&[limit("app", 3600, 3600, "block")])[0]
            .title
            .contains("blocked"));
    }

    #[test]
    fn enforcement_waits_for_grace_and_respects_overrides() {
        let mut first = HashMap::new();
        let ls = [
            limit("app", 3700, 3600, "warn_then_block"),
            limit("app", 3700, 3600, "notify"),
        ];
        let e = enforcement_times(&ls, &mut first, at(10, 0));
        assert_eq!(e.len(), 1, "notify-only limits never block");
        assert_eq!(e[0].1, at(10, 1));
        // Next check keeps the original reach time.
        assert_eq!(
            enforcement_times(&ls, &mut first, at(10, 0) + Duration::seconds(15))[0].1,
            at(10, 1)
        );
        // An override (+15 min) un-blocks until the new allowance is used.
        let extended = LimitStatus {
            extra_secs: 900,
            ..ls[0].clone()
        };
        assert!(enforcement_times(&[extended], &mut first, at(10, 2)).is_empty());
        assert_eq!(
            enforcement_times(
                &[limit("app", 3600, 3600, "block")],
                &mut HashMap::new(),
                at(11, 0)
            )[0]
            .1,
            at(11, 0)
        );
    }

    #[test]
    fn overrides_are_capped_per_day() {
        let conn = db::open_in_memory().unwrap();
        override_limit(&conn, 1, "2026-11-18", 2).unwrap();
        override_limit(&conn, 2, "2026-11-18", 2).unwrap();
        assert!(override_limit(&conn, 1, "2026-11-18", 2)
            .unwrap_err()
            .contains("all 2"));
        assert!(override_limit(&conn, 1, "2026-11-18", 0)
            .unwrap_err()
            .contains("turned off"));
        let extra: i64 = conn
            .query_row(
                "SELECT extra_secs FROM limit_overrides WHERE limit_id = 1",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(extra, 900);
    }

    #[test]
    fn break_reminder_after_long_continuous_use() {
        let spans = [(at(9, 0), at(10, 0)), (at(10, 2), at(11, 5))];
        let n = break_notice(&spans, at(11, 5), 120, "computer").expect("2h05m continuous");
        assert_eq!(n.key, "break:2026-11-18 09:00:00");
        assert!(break_notice(&spans, at(11, 5), 180, "computer").is_none());
        assert!(break_notice(&spans, at(12, 0), 120, "computer").is_none());
        let with_gap = [(at(9, 0), at(10, 0)), (at(10, 30), at(11, 5))];
        assert!(break_notice(&with_gap, at(11, 5), 60, "computer").is_none());
        assert!(break_notice(&spans, at(11, 5), 0, "computer").is_none());
    }

    #[test]
    fn moving_the_clock_forward_does_not_reset_limits() {
        let conn = db::open_in_memory().unwrap();
        let (app, _) =
            db::get_or_create_app(&conn, "steam.exe", "", || "Steam".into(), at(9, 0)).unwrap();
        conn.execute(
            "INSERT INTO usage_limits (target_type, target_id, daily_limit_secs, action) VALUES ('app', ?1, 1800, 'block')",
            params![app],
        )
        .unwrap();
        // 20 minutes on the 18th, then the clock is moved forward a day.
        let id = db::insert_usage(&conn, app, at(9, 0)).unwrap();
        db::update_span(&conn, db::SpanKind::Usage, id, at(9, 0), at(9, 20)).unwrap();
        let tomorrow = |h, m| at(h, m) + chrono::Duration::days(1);
        crate::clock::record(&conn, tomorrow(9, 20), 86_400).unwrap();
        // 15 more minutes, recorded under the 19th.
        let id = db::insert_usage(&conn, app, tomorrow(9, 20)).unwrap();
        db::update_span(
            &conn,
            db::SpanKind::Usage,
            id,
            tomorrow(9, 20),
            tomorrow(9, 35),
        )
        .unwrap();

        let ls = current_status(&conn, tomorrow(9, 35)).unwrap();
        assert_eq!(ls[0].used_secs, 35 * 60);
        assert!(ls[0].exceeded(), "still the real 18th");
        assert_eq!(
            crate::clock::limit_day(&conn, tomorrow(9, 35)).unwrap(),
            "2026-11-18"
        );

        // Real midnight (the clock shows the 20th): a new day, as usual.
        let next = at(0, 5) + chrono::Duration::days(2);
        assert_eq!(current_status(&conn, next).unwrap()[0].used_secs, 0);
    }

    #[test]
    fn status_query_sums_today_with_overrides() {
        let conn = db::open_in_memory().unwrap();
        let (app, _) =
            db::get_or_create_app(&conn, "steam.exe", "", || "Steam".into(), at(9, 0)).unwrap();
        let id = db::insert_usage(&conn, app, at(9, 0)).unwrap();
        db::update_span(&conn, db::SpanKind::Usage, id, at(9, 0), at(9, 30)).unwrap();
        conn.execute(
            "INSERT INTO usage_limits (target_type, target_id, daily_limit_secs, action) VALUES ('app', ?1, 1800, 'block')",
            params![app],
        )
        .unwrap();
        let ls = limit_status(&conn, "2026-11-18").unwrap();
        assert_eq!(
            (ls[0].name.as_str(), ls[0].key.as_str(), ls[0].used_secs),
            ("Steam", "steam.exe", 1800)
        );
        assert!(ls[0].exceeded());
        override_limit(&conn, ls[0].id, "2026-11-18", 1).unwrap();
        let ls = limit_status(&conn, "2026-11-18").unwrap();
        assert_eq!((ls[0].extra_secs, ls[0].overrides_used), (900, 1));
        assert!(!ls[0].exceeded());
    }

    #[test]
    fn goal_reminder_lists_pending_goals_after_set_time() {
        let g = |label: &str, state: &str| crate::goals::GoalStatus {
            uuid: String::new(),
            by_device: Vec::new(),
            id: 1,
            kind: "custom".into(),
            category_id: None,
            category: None,
            color: String::new(),
            target: 0,
            title: Some(label.into()),
            enabled: true,
            current: 0,
            state: state.into(),
            label: label.into(),
        };
        let goals = [g("Read 20 pages", "in_progress"), g("Exercise", "achieved")];
        assert!(goal_reminder(&goals, at(19, 0), "20:00").is_none());
        let n = goal_reminder(&goals, at(20, 5), "20:00").unwrap();
        assert_eq!(n.title, "1 goal left today");
        assert_eq!(n.body, "Read 20 pages");
        assert!(goal_reminder(&goals, at(21, 0), "").is_none(), "off");
    }

    #[test]
    fn launcher_limits_count_their_games_and_site_limits_their_subdomains() {
        let conn = db::open_in_memory().unwrap();
        let (launcher, _) = db::get_or_create_app(
            &conn,
            "launcher.exe",
            r"C:\Program Files\HoYoPlay\launcher.exe",
            || "x".into(),
            at(9, 0),
        )
        .unwrap();
        let (game, _) = db::get_or_create_app(
            &conn,
            "GenshinImpact.exe",
            r"C:\Program Files\HoYoPlay\games\Genshin Impact game\GenshinImpact.exe",
            || "Genshin Impact".into(),
            at(9, 0),
        )
        .unwrap();
        for (app, h, mins) in [(launcher, 9, 1), (game, 10, 40)] {
            let id = db::insert_usage(&conn, app, at(h, 0)).unwrap();
            db::update_span(&conn, db::SpanKind::Usage, id, at(h, 0), at(h, mins)).unwrap();
        }
        let yt = db::get_or_create_website(&conn, "youtube.com", at(9, 0)).unwrap();
        let m = db::get_or_create_website(&conn, "m.youtube.com", at(9, 0)).unwrap();
        for (site, h) in [(yt, 11), (m, 12)] {
            let id = db::insert_website_session(&conn, site, "chrome", at(h, 0)).unwrap();
            db::update_span(&conn, db::SpanKind::Website, id, at(h, 0), at(h, 10)).unwrap();
        }
        conn.execute("INSERT INTO usage_limits (target_type, target_id, daily_limit_secs, action) VALUES ('app', ?1, 1800, 'block')", params![launcher]).unwrap();
        conn.execute("INSERT INTO usage_limits (target_type, target_id, daily_limit_secs, action) VALUES ('website', ?1, 3600, 'notify')", params![yt]).unwrap();

        let ls = limit_status(&conn, "2026-11-18").unwrap();
        assert_eq!(ls[0].used_secs, 41 * 60, "launcher + game");
        assert!(ls[0].scope.as_deref().unwrap().ends_with(r"\hoyoplay\"));
        assert!(ls[0].exceeded());
        assert!(ls[0].target().matches(
            "genshinimpact.exe",
            Some(r"c:\program files\hoyoplay\games\genshin impact game\genshinimpact.exe"),
            None
        ));
        assert_eq!(ls[1].used_secs, 20 * 60, "youtube.com + m.youtube.com");
    }

    #[test]
    fn a_group_counts_and_blocks_all_its_apps_and_sites() {
        let conn = db::open_in_memory().unwrap();
        let (discord, _) =
            db::get_or_create_app(&conn, "Discord.exe", "", || "Discord".into(), at(9, 0)).unwrap();
        let (steam, _) =
            db::get_or_create_app(&conn, "steam.exe", "", || "Steam".into(), at(9, 0)).unwrap();
        let insta = db::get_or_create_website(&conn, "instagram.com", at(9, 0)).unwrap();
        let tiktok = db::get_or_create_website(&conn, "www.tiktok.com", at(9, 0)).unwrap();
        for (app, h, mins) in [(discord, 9, 10), (steam, 10, 30)] {
            let id = db::insert_usage(&conn, app, at(h, 0)).unwrap();
            db::update_span(&conn, db::SpanKind::Usage, id, at(h, 0), at(h, mins)).unwrap();
        }
        for (site, h, mins) in [(insta, 11, 15), (tiktok, 12, 20)] {
            let id = db::insert_website_session(&conn, site, "chrome", at(h, 0)).unwrap();
            db::update_span(&conn, db::SpanKind::Website, id, at(h, 0), at(h, mins)).unwrap();
        }
        // "Social media": instagram.com + Discord + tiktok.com, 30 minutes. Steam isn't in it.
        let m = |kind: &str, key: &str| LimitMember {
            kind: kind.into(),
            key: key.into(),
        };
        let members = clean_members(
            &[
                m("app", "Discord.exe"),
                m("website", "www.TikTok.com"),
                m("website", "instagram.com"), // the limit's own site: dropped
                m("app", "discord.exe"),       // duplicate: dropped
            ],
            Some(("instagram.com", "website")),
        )
        .unwrap();
        assert_eq!(members.len(), 2);
        conn.execute(
            "INSERT INTO usage_limits (target_type, target_id, daily_limit_secs, action, label, members)
             VALUES ('website', ?1, 1800, 'block', 'Social media', ?2)",
            params![insta, serde_json::to_string(&members).unwrap()],
        )
        .unwrap();

        let l = &limit_status(&conn, "2026-11-18").unwrap()[0];
        assert_eq!(l.display_name(), "Social media");
        assert_eq!(
            l.used_secs,
            (15 + 10 + 20) * 60,
            "instagram + Discord + tiktok, not Steam"
        );
        assert!(l.exceeded());
        assert_eq!(l.site_keys(), ["instagram.com", "tiktok.com"]);
        let apps: Vec<String> = l.app_targets().into_iter().map(|t| t.exe).collect();
        assert_eq!(apps, ["discord.exe"]);
        assert!(limit_notices(std::slice::from_ref(l))[0]
            .title
            .contains("Social media"));
    }

    #[test]
    fn group_members_are_checked() {
        let bad = |kind: &str, key: &str| {
            clean_members(
                &[LimitMember {
                    kind: kind.into(),
                    key: key.into(),
                }],
                None,
            )
            .is_err()
        };
        assert!(bad("website", "not a domain"));
        assert!(bad("website", "localhost"));
        assert!(bad("app", r"C:\games\x.exe"));
        assert!(bad("folder", "x"));
        assert!(!bad("app", "com.instagram.android"));
        assert!(!bad("website", "news.ycombinator.com"));
        let many: Vec<LimitMember> = (0..51)
            .map(|i| LimitMember {
                kind: "website".into(),
                key: format!("site{i}.com"),
            })
            .collect();
        assert!(clean_members(&many, None).is_err());
    }

    fn input(target_id: i64, secs: i64) -> LimitInput {
        LimitInput {
            target_type: "app".into(),
            target_id,
            daily_limit_secs: secs,
            warn_pct: 80,
            action: "block".into(),
            enabled: true,
            reach: None,
            label: None,
            members: None,
            day_secs: None,
            period: None,
        }
    }

    #[test]
    fn limits_are_checked_before_saving() {
        let conn = crate::db::open_in_memory().unwrap();
        let (app, _) =
            crate::db::get_or_create_app(&conn, "steam.exe", "", || "Steam".into(), at(9, 0))
                .unwrap();
        let refused = |l: LimitInput| save(&conn, l).unwrap_err();
        assert!(refused(LimitInput {
            action: "explode".into(),
            ..input(app, 3600)
        })
        .contains("unknown limit action"));
        assert!(refused(LimitInput {
            reach: Some("planet".into()),
            ..input(app, 3600)
        })
        .contains("this device or all"));
        assert!(refused(LimitInput {
            target_type: "printer".into(),
            ..input(app, 3600)
        })
        .contains("an app or a website"));
        assert!(refused(LimitInput {
            period: Some("month".into()),
            ..input(app, 3600)
        })
        .contains("per day or per week"));
        assert!(refused(LimitInput {
            label: Some("x".repeat(61)),
            ..input(app, 3600)
        })
        .contains("60 characters"));
        assert!(refused(input(app, 59)).contains("between 1 minute and 24 hours"));
        assert!(refused(input(app, 25 * 3600)).contains("between 1 minute and 24 hours"));
        assert!(refused(LimitInput {
            warn_pct: 100,
            ..input(app, 3600)
        })
        .contains("10% and 99%"));
        let count = || {
            conn.query_row("SELECT COUNT(*) FROM usage_limits", [], |r| {
                r.get::<_, i64>(0)
            })
            .unwrap()
        };
        assert_eq!(count(), 0, "nothing saved");

        // A weekly budget may go past a day.
        save(
            &conn,
            LimitInput {
                period: Some("week".into()),
                ..input(app, 30 * 3600)
            },
        )
        .unwrap();
        assert_eq!(count(), 1);
    }

    #[test]
    fn one_limit_per_app_and_a_changed_limit_warns_again() {
        let conn = crate::db::open_in_memory().unwrap();
        let (app, _) =
            crate::db::get_or_create_app(&conn, "steam.exe", "", || "Steam".into(), at(9, 0))
                .unwrap();
        save(&conn, input(app, 3600)).unwrap();
        let id: i64 = conn
            .query_row("SELECT id FROM usage_limits", [], |r| r.get(0))
            .unwrap();
        crate::db::mark_notified(&conn, &format!("limit:{id}:warn"), "2026-11-18").unwrap();

        save(
            &conn,
            LimitInput {
                label: Some("  Games ".into()),
                ..input(app, 1800)
            },
        )
        .unwrap();
        let (n, secs, label): (i64, i64, String) = conn
            .query_row(
                "SELECT COUNT(*), MAX(daily_limit_secs), MAX(label) FROM usage_limits",
                [],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )
            .unwrap();
        assert_eq!(
            (n, secs, label.as_str()),
            (1, 1800, "Games"),
            "updated in place"
        );
        let warned = |conn: &Connection| {
            conn.query_row(
                "SELECT COUNT(*) FROM sent_notifications WHERE key LIKE 'limit:%'",
                [],
                |r| r.get::<_, i64>(0),
            )
            .unwrap()
        };
        assert_eq!(warned(&conn), 0, "may warn again today");
        assert_eq!(target_key(&conn, id).unwrap().as_deref(), Some("steam.exe"));

        crate::db::mark_notified(&conn, &format!("limit:{id}:warn"), "2026-11-18").unwrap();
        delete(&conn, id).unwrap();
        assert_eq!(
            conn.query_row("SELECT COUNT(*) FROM usage_limits", [], |r| r
                .get::<_, i64>(0))
                .unwrap(),
            0
        );
        assert_eq!(warned(&conn), 0);
    }

    #[test]
    fn limit_for_site_finds_the_blocking_limit_for_a_domain() {
        let yt = limit("website", 100, 3600, "block");
        assert_eq!(
            limit_for_site(std::slice::from_ref(&yt), "youtube.com").map(|l| l.id),
            Some(7)
        );
        assert!(
            limit_for_site(std::slice::from_ref(&yt), "m.YouTube.com").is_some(),
            "a subdomain"
        );
        assert!(
            limit_for_site(std::slice::from_ref(&yt), "notyoutube.com").is_none(),
            "a look-alike"
        );
        assert!(limit_for_site(std::slice::from_ref(&yt), "youtube.co").is_none());
        let notify = limit("website", 4000, 3600, "notify");
        assert!(limit_for_site(&[notify], "youtube.com").is_none());
        let mut off = yt.clone();
        off.enabled = false;
        assert!(limit_for_site(&[off], "youtube.com").is_none());
        // An app limit only covers sites through its group (#6).
        let mut group = limit("app", 100, 3600, "warn_then_block");
        group.id = 8;
        group.key = "steam.exe".into();
        group.members = vec![LimitMember {
            kind: "website".into(),
            key: "reddit.com".into(),
        }];
        assert_eq!(
            limit_for_site(std::slice::from_ref(&group), "old.reddit.com").map(|l| l.id),
            Some(8)
        );
        assert!(limit_for_site(std::slice::from_ref(&group), "steam.exe").is_none());
        // A used-up limit wins over one that still has time.
        let mut done = limit("website", 4000, 3600, "block");
        done.id = 9;
        assert_eq!(
            limit_for_site(&[yt.clone(), done], "youtube.com").map(|l| l.id),
            Some(9)
        );
        assert_eq!(limit_for_site(&[yt], "youtube.com").map(|l| l.id), Some(7));
    }

    #[test]
    fn extend_adds_time_unblocks_and_stops_at_the_daily_cap() {
        let conn = db::open_in_memory().unwrap();
        let t = crate::clock::now();
        let yt = db::get_or_create_website(&conn, "youtube.com", t).unwrap();
        conn.execute(
            "INSERT INTO usage_limits (target_type, target_id, daily_limit_secs, action) VALUES ('website', ?1, 60, 'block')",
            params![yt],
        )
        .unwrap();
        let id = conn.last_insert_rowid();
        db::set_setting(&conn, "overrides_per_day", "1").unwrap();
        let shared = Shared::new(false, 300);
        shared
            .blocklist
            .lock()
            .unwrap()
            .extend(["youtube.com".to_string(), "x.com".to_string()]);
        assert_eq!(extensions_left(&conn, t).unwrap(), (1, 1));

        assert_eq!(extend(&conn, &shared, id, t).unwrap(), 0);
        assert_eq!(*shared.blocklist.lock().unwrap(), vec!["x.com".to_string()]);
        assert_eq!(
            current_status(&conn, t).unwrap()[0].extra_secs,
            OVERRIDE_SECS
        );
        assert_eq!(extensions_left(&conn, t).unwrap(), (0, 1));
        let again = extend(&conn, &shared, id, t).unwrap_err();
        assert!(again.contains("all 1 extension"), "{again}");
    }

    /// Steam used for 30 minutes today, with `secs` as its daily limit.
    fn used_steam(secs: i64) -> (Connection, i64, i64) {
        let conn = db::open_in_memory().unwrap();
        let (app, _) =
            db::get_or_create_app(&conn, "steam.exe", "", || "Steam".into(), at(9, 0)).unwrap();
        let row = db::insert_usage(&conn, app, at(9, 0)).unwrap();
        db::update_span(&conn, db::SpanKind::Usage, row, at(9, 0), at(9, 30)).unwrap();
        save(&conn, input(app, secs)).unwrap();
        let id = current_status(&conn, at(10, 0)).unwrap()[0].id;
        (conn, app, id)
    }

    /// A used-up limit with a group member, on all devices, to loosen.
    fn locked() -> (Connection, i64, i64, impl Fn(i64) -> LimitInput) {
        let (conn, app, id) = used_steam(1800);
        let full = move |app: i64| LimitInput {
            reach: Some("all".into()),
            members: Some(vec![LimitMember {
                kind: "website".into(),
                key: "steampowered.com".into(),
            }]),
            ..input(app, 1800)
        };
        save(&conn, full(app)).unwrap();
        (conn, app, id, full)
    }

    fn refused<T: std::fmt::Debug>(r: Result<T, String>) {
        let e = r.unwrap_err();
        assert!(e.contains("Steam") && e.contains(STOP_PHRASE), "{e}");
    }

    /// Every way of loosening `full`.
    fn loosened(full: &dyn Fn() -> LimitInput) -> Vec<LimitInput> {
        let mut wed = vec![None; 7];
        wed[2] = Some(3600);
        let with = |change: &dyn Fn(&mut LimitInput)| {
            let mut l = full();
            change(&mut l);
            l
        };
        vec![
            with(&|l| l.daily_limit_secs = 1860),
            with(&|l| l.day_secs = Some(wed.clone())),
            with(&|l| l.period = Some("week".into())),
            with(&|l| l.action = "notify".into()),
            with(&|l| l.enabled = false),
            with(&|l| l.members = Some(Vec::new())),
            with(&|l| l.reach = None),
        ]
    }

    #[test]
    fn loosening_a_used_up_limit_takes_the_phrase() {
        let (conn, app, _, full) = locked();
        for l in loosened(&|| full(app)) {
            refused(set(&conn, l, None, at(10, 0)));
        }
        for l in loosened(&|| full(app)) {
            refused(set(&conn, l, Some("please"), at(10, 0)));
        }
        let l = &current_status(&conn, at(10, 0)).unwrap()[0];
        assert!(
            l.locks() && l.base_limit_secs == 1800 && l.members.len() == 1,
            "nothing changed"
        );
        let typed = format!(" {} ", STOP_PHRASE.to_uppercase());
        for i in 0..loosened(&|| full(app)).len() {
            let (conn, app, _, full) = locked();
            let l = loosened(&|| full(app)).swap_remove(i);
            set(&conn, l, Some(&typed), at(10, 0)).unwrap();
        }
    }

    #[test]
    fn tightening_a_used_up_limit_is_free() {
        let (conn, app, _, full) = locked();
        let mut wed = vec![None; 7];
        wed[2] = Some(600);
        let l = LimitInput {
            daily_limit_secs: 1200,
            day_secs: Some(wed),
            warn_pct: 50,
            action: "warn_then_block".into(),
            ..full(app)
        };
        set(&conn, l, None, at(10, 0)).unwrap();
        // Saving it again without the group or the weekdays keeps them.
        let again = LimitInput {
            members: None,
            daily_limit_secs: 1200,
            ..full(app)
        };
        set(&conn, again, None, at(10, 0)).unwrap();
    }

    #[test]
    fn a_limit_that_is_not_used_up_is_free_to_change() {
        let (conn, app, id) = used_steam(3600);
        let off = LimitInput {
            enabled: false,
            ..input(app, 7200)
        };
        set(&conn, off, None, at(10, 0)).unwrap();
        // Switched off or only notifying, a full limit locks nothing.
        save(
            &conn,
            LimitInput {
                enabled: false,
                ..input(app, 1800)
            },
        )
        .unwrap();
        check_lock(&conn, None, at(10, 0)).unwrap();
        save(
            &conn,
            LimitInput {
                action: "notify".into(),
                ..input(app, 1800)
            },
        )
        .unwrap();
        check_lock(&conn, None, at(10, 0)).unwrap();
        remove(&conn, id, None, at(10, 0)).unwrap();
    }

    #[test]
    fn deleting_a_used_up_limit_takes_the_phrase() {
        let (conn, _, id) = used_steam(1800);
        refused(remove(&conn, id, None, at(10, 0)));
        // Another limit, with time left, can go.
        let t = db::get_or_create_website(&conn, "youtube.com", at(9, 0)).unwrap();
        save(
            &conn,
            LimitInput {
                target_type: "website".into(),
                ..input(t, 600)
            },
        )
        .unwrap();
        let other = current_status(&conn, at(10, 0)).unwrap()[1].id;
        remove(&conn, other, None, at(10, 0)).unwrap();
        remove(&conn, id, Some(STOP_PHRASE), at(10, 0)).unwrap();
        assert!(current_status(&conn, at(10, 0)).unwrap().is_empty());
    }

    #[test]
    fn extra_time_does_not_open_the_lock() {
        let (conn, app, id) = used_steam(1800);
        // "+15" itself asks nothing and unblocks, but the limit stays locked.
        override_limit(&conn, id, "2026-11-18", 1).unwrap();
        assert!(!current_status(&conn, at(10, 0)).unwrap()[0].exceeded());
        refused(remove(&conn, id, None, at(10, 0)));
        refused(set(&conn, input(app, 3600), None, at(10, 0)));
        refused(check_lock(&conn, None, at(10, 0)));
        refused(set_overrides_per_day(&conn, 5, None, at(10, 0)));
        set(&conn, input(app, 1200), None, at(10, 0)).unwrap();
        remove(&conn, id, Some(STOP_PHRASE), at(10, 0)).unwrap();
    }

    #[test]
    fn an_extension_within_the_allowance_is_free_but_more_extensions_are_not() {
        let (conn, _, _) = used_steam(1800);
        refused(check_lock(&conn, None, at(10, 0)));
        check_lock(&conn, Some(STOP_PHRASE), at(10, 0)).unwrap();
        refused(set_overrides_per_day(&conn, 5, None, at(10, 0)));
        set_overrides_per_day(&conn, 1, None, at(10, 0)).unwrap();
        set_overrides_per_day(&conn, 0, None, at(10, 0)).unwrap();
        set_overrides_per_day(&conn, 1, Some(STOP_PHRASE), at(10, 0)).unwrap();
        assert!(set_overrides_per_day(&conn, 6, None, at(10, 0)).is_err());
    }
}
