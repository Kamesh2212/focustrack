//! Learning tracks and timed challenges (#107), results read from the site's
//! own page by the extension (#108), and solving one to unlock something that
//! Focus first blocks. LeetCode is the first track; others are another entry
//! in `TRACKS`. Computers only.
//!
//! The list holds only titles, links, difficulty and topics (THIRD_PARTY.md),
//! plus problems the user added. FocusTrack never contacts the site: links open
//! in the user's own browser. Each challenge is one shared setting
//! (`study.challenge:<id>`), like study entries.

use crate::db;
use crate::profiles::BlockPreview;
use crate::shared_store::{load, one, put};
use chrono::{Duration, NaiveDateTime};
use rand::seq::SliceRandom;
use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::sync::OnceLock;

pub(crate) const PREFIX: &str = "study.challenge:";
const OWN: &str = "study.problem:";
/// Random skips this many of the newest challenges, even when all were tried.
const NO_REPEAT: usize = 10;
/// LeetCode's difficulties, easiest first.
pub const DIFFICULTIES: &[&str] = &["easy", "medium", "hard"];
const UNLOCK_KEY: &str = "solve_to_unlock";
pub const UNLOCK_LIMIT_MINS: i64 = 20;
pub const UNLOCK_OPEN_MINS: i64 = 10;
/// After a failed try, the next one has to wait.
const COOLDOWN_MINS: i64 = 10;
/// The extension said it can read results within this time.
pub const CHECKER_SECS: i64 = 180;

pub struct Track {
    pub id: &'static str,
    pub name: &'static str,
    /// The item's link is this plus its ID plus "/".
    pub base: &'static str,
    data: &'static str,
}

pub const TRACKS: &[Track] = &[Track {
    id: "leetcode",
    name: "LeetCode",
    base: "https://leetcode.com/problems/",
    data: include_str!("../data/leetcode.tsv"),
}];

/// A problem as saved. The UI lists them as [`Item`]s.
#[derive(Debug, Clone, Serialize, Deserialize, Default, PartialEq)]
#[serde(rename_all = "camelCase", default)]
#[cfg_attr(test, derive(ts_rs::TS), ts(export, rename = "SavedProblem"))]
pub struct Problem {
    pub id: String,
    pub title: String,
    pub difficulty: String,
    pub topics: Vec<String>,
    /// Added by the user.
    pub own: bool,
    pub deleted: bool,
}

fn parse(line: &str) -> Option<Problem> {
    let mut f = line.trim_end_matches(['\r', '\n']).split('\t');
    Some(Problem {
        id: f.next()?.to_string(),
        title: f.next()?.to_string(),
        difficulty: f.next()?.to_string(),
        topics: f
            .next()
            .unwrap_or("")
            .split(',')
            .filter(|t| !t.is_empty())
            .map(str::to_string)
            .collect(),
        ..Default::default()
    })
}

fn built_in(track: &str) -> &'static [Problem] {
    static ALL: OnceLock<HashMap<&'static str, Vec<Problem>>> = OnceLock::new();
    ALL.get_or_init(|| {
        TRACKS
            .iter()
            .map(|t| {
                let lines = t.data.lines().filter(|l| !l.starts_with('#'));
                (t.id, lines.filter_map(parse).collect())
            })
            .collect()
    })
    .get(track)
    .map_or(&[], Vec::as_slice)
}

fn problems(conn: &Connection, track: &str) -> rusqlite::Result<Vec<Problem>> {
    let mut v = built_in(track).to_vec();
    if track == "leetcode" {
        let known: HashSet<String> = v.iter().map(|p| p.id.clone()).collect();
        v.extend(
            load::<Problem>(conn, OWN)?
                .into_iter()
                .filter(|p| !p.deleted && !known.contains(&p.id)),
        );
    }
    Ok(v)
}

/// `two-sum` from a problem's link (or the name itself).
pub fn slug(text: &str) -> Option<String> {
    let t = text.trim().to_ascii_lowercase();
    let s = match t.split_once("leetcode.com/problems/") {
        Some(("" | "https://" | "http://" | "www." | "https://www." | "http://www.", rest)) => {
            rest.split(['/', '?', '#']).next().unwrap_or("").to_string()
        }
        Some(_) => return None,
        None => t,
    };
    let ok = !s.is_empty()
        && s.len() <= 120
        && s.chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-');
    ok.then_some(s)
}

/// Adds a problem to the pool (a pasted link, or the extension's button).
pub fn add(
    conn: &Connection,
    link: &str,
    title: &str,
    difficulty: &str,
    topics: &[String],
) -> Result<Problem, String> {
    let id = slug(link).ok_or("Paste a link like https://leetcode.com/problems/two-sum/")?;
    if !DIFFICULTIES.contains(&difficulty) {
        return Err("Choose easy, medium or hard".into());
    }
    let all = problems(conn, "leetcode").map_err(|e| e.to_string())?;
    if all.iter().any(|p| p.id == id) {
        return Err("This problem is already in the list".into());
    }
    let mut title: String = title.trim().chars().take(120).collect();
    if title.is_empty() {
        let words = id.split('-').map(|w| {
            let mut c = w.chars();
            c.next().map_or(String::new(), |f| {
                f.to_uppercase().collect::<String>() + c.as_str()
            })
        });
        title = words.collect::<Vec<_>>().join(" ");
    }
    let p = Problem {
        id,
        title,
        difficulty: difficulty.into(),
        topics: topics
            .iter()
            .take(5)
            .map(|t| t.chars().take(40).collect())
            .collect(),
        own: true,
        deleted: false,
    };
    put(conn, OWN, &p.id, &p)?;
    Ok(p)
}

pub fn remove(conn: &Connection, id: &str) -> Result<(), String> {
    let mut p: Problem = one(conn, OWN, id).ok_or("That problem isn't one you added")?;
    p.deleted = true;
    put(conn, OWN, id, &p)
}

/// What a solved challenge opens for a while.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS), ts(rename = "ChallengeUnlock"))]
pub struct Unlock {
    /// `app` | `site`
    pub kind: String,
    /// Exe name (lowercase) or domain.
    pub key: String,
    pub name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Default)]
#[serde(rename_all = "camelCase", default)]
#[cfg_attr(test, derive(ts_rs::TS), ts(export))]
pub struct Challenge {
    pub id: String,
    pub track: String,
    pub item: String,
    pub title: String,
    pub difficulty: String,
    pub topics: Vec<String>,
    pub url: String,
    /// `YYYY-MM-DD HH:MM:SS`
    pub start: String,
    pub end: Option<String>,
    pub limit_mins: i64,
    /// `running` | `accepted` | `not_accepted` | `timed_out` | `given_up`
    pub outcome: String,
    /// Read from the site's own result (#108); false: the user's word.
    pub verified: bool,
    /// The device it runs on.
    pub device: String,
    /// The site's last result while it runs, e.g. "Wrong Answer".
    pub last: Option<String>,
    pub unlock: Option<Unlock>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct TrackInfo {
    pub id: String,
    pub name: String,
    pub topics: Vec<String>,
    pub count: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS), ts(export, rename = "ChallengeData"))]
pub struct Overview {
    pub tracks: Vec<TrackInfo>,
    pub active: Option<Challenge>,
    /// Newest first, finished ones.
    pub history: Vec<Challenge>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS), ts(export, rename = "Problem"))]
pub struct Item {
    #[serde(flatten)]
    pub problem: Problem,
    pub attempts: usize,
    pub solved: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS), ts(export, rename = "ProblemSearch"))]
pub struct Found {
    pub total: usize,
    /// The first 100.
    pub items: Vec<Item>,
}

/// What to start: a chosen item, or a random one with these filters.
#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct Choice {
    pub track: String,
    pub item: Option<String>,
    /// Any of these; none means any difficulty.
    pub difficulties: Vec<String>,
    pub topic: Option<String>,
    pub limit_mins: i64,
}

fn given(s: &Option<String>) -> Option<&str> {
    s.as_deref().filter(|v| !v.is_empty())
}

impl Choice {
    fn matches(&self, p: &Problem) -> bool {
        (self.difficulties.is_empty() || self.difficulties.contains(&p.difficulty))
            && given(&self.topic).is_none_or(|t| p.topics.iter().any(|x| x == t))
    }
}

/// All challenges, oldest first.
pub fn all(conn: &Connection) -> rusqlite::Result<Vec<Challenge>> {
    let mut v: Vec<Challenge> = load(conn, PREFIX)?;
    v.sort_by(|a, b| (&a.start, &a.id).cmp(&(&b.start, &b.id)));
    Ok(v)
}

fn every(conn: &Connection) -> Result<Vec<Challenge>, String> {
    all(conn).map_err(|e| e.to_string())
}

fn me(conn: &Connection) -> String {
    crate::device::id(conn).unwrap_or_default()
}

fn ended(c: &Challenge) -> Option<NaiveDateTime> {
    c.end.as_deref().and_then(db::parse_time)
}

fn running(list: &[Challenge], device: &str) -> Option<Challenge> {
    list.iter()
        .find(|c| c.outcome == "running" && c.device == device)
        .cloned()
}

/// Ends this device's challenges whose time is up; returns them.
pub fn expire(conn: &Connection, now: NaiveDateTime) -> Result<Vec<Challenge>, String> {
    let me = me(conn);
    let mut out = Vec::new();
    for mut c in every(conn)? {
        if c.outcome != "running" || c.device != me {
            continue;
        }
        let due = db::parse_time(&c.start).map(|s| s + Duration::minutes(c.limit_mins));
        let Some(end) = due.filter(|d| *d <= now) else {
            continue;
        };
        c.outcome = "timed_out".into();
        c.end = Some(db::fmt_time(end));
        put(conn, PREFIX, &c.id, &c)?;
        out.push(c);
    }
    Ok(out)
}

pub fn overview(conn: &Connection) -> rusqlite::Result<Overview> {
    let list = all(conn)?;
    let mut tracks = Vec::new();
    for t in TRACKS {
        let items = problems(conn, t.id)?;
        let mut topics: Vec<String> = items.iter().flat_map(|p| p.topics.clone()).collect();
        topics.sort();
        topics.dedup();
        tracks.push(TrackInfo {
            id: t.id.into(),
            name: t.name.into(),
            topics,
            count: items.len(),
        });
    }
    Ok(Overview {
        tracks,
        active: running(&list, &me(conn)),
        history: list
            .into_iter()
            .rev()
            .filter(|c| c.outcome != "running")
            .take(100)
            .collect(),
    })
}

pub fn find(conn: &Connection, c: &Choice, text: &str) -> rusqlite::Result<Found> {
    let list = all(conn)?;
    let text = text.trim().to_lowercase();
    let found: Vec<Problem> = problems(conn, &c.track)?
        .into_iter()
        .filter(|p| c.matches(p) && (text.is_empty() || p.title.to_lowercase().contains(&text)))
        .collect();
    let total = found.len();
    let item = |problem: Problem| {
        let mine = || {
            list.iter()
                .filter(|x| x.track == c.track && x.item == problem.id)
        };
        Item {
            attempts: mine().count(),
            solved: mine().any(|x| x.outcome == "accepted"),
            problem: problem.clone(),
        }
    };
    Ok(Found {
        total,
        items: found.into_iter().take(100).map(item).collect(),
    })
}

/// A random problem: the least tried ones first, and not one from just now if
/// that can be avoided. `unsolved`: never one solved before.
fn pick(
    conn: &Connection,
    list: &[Challenge],
    c: &Choice,
    unsolved: bool,
) -> Result<Problem, String> {
    let mine: Vec<&Challenge> = list.iter().filter(|x| x.track == c.track).collect();
    let mut tries: HashMap<&str, usize> = HashMap::new();
    for x in &mine {
        *tries.entry(&x.item).or_default() += 1;
    }
    let solved: HashSet<&str> = mine
        .iter()
        .filter(|x| x.outcome == "accepted")
        .map(|x| x.item.as_str())
        .collect();
    let recent: HashSet<&str> = mine
        .iter()
        .rev()
        .take(NO_REPEAT)
        .map(|x| x.item.as_str())
        .collect();
    let all = problems(conn, &c.track).map_err(|e| e.to_string())?;
    let n = |p: &Problem| tries.get(p.id.as_str()).copied().unwrap_or(0);
    let matching: Vec<&Problem> = all
        .iter()
        .filter(|p| c.matches(p) && !(unsolved && solved.contains(p.id.as_str())))
        .collect();
    let fewest = matching.iter().map(|p| n(p)).min().unwrap_or(0);
    let least: Vec<&Problem> = matching.into_iter().filter(|p| n(p) == fewest).collect();
    let fresh: Vec<&Problem> = least
        .iter()
        .copied()
        .filter(|p| !recent.contains(p.id.as_str()))
        .collect();
    let pool = if fresh.is_empty() { least } else { fresh };
    pool.choose(&mut rand::thread_rng())
        .map(|p| (*p).clone())
        .ok_or_else(|| "No problem matches. Choose another difficulty or topic.".into())
}

fn track(id: &str) -> Result<&'static Track, String> {
    TRACKS
        .iter()
        .find(|t| t.id == id)
        .ok_or_else(|| "Unknown track".into())
}

fn set_problem(c: &mut Challenge, p: Problem) -> Result<(), String> {
    c.url = format!("{}{}/", track(&c.track)?.base, p.id);
    c.item = p.id;
    c.title = p.title;
    c.difficulty = p.difficulty;
    c.topics = p.topics;
    c.last = None;
    Ok(())
}

fn begin(
    conn: &Connection,
    c: &Choice,
    unlock: Option<Unlock>,
    now: NaiveDateTime,
) -> Result<Challenge, String> {
    track(&c.track)?;
    expire(conn, now)?;
    let list = every(conn)?;
    let device = me(conn);
    if running(&list, &device).is_some() {
        return Err("A challenge is already running. Finish it first.".into());
    }
    let p = match given(&c.item) {
        Some(id) => problems(conn, &c.track)
            .map_err(|e| e.to_string())?
            .into_iter()
            .find(|p| p.id == id)
            .ok_or("That problem isn't in the list")?,
        None => pick(conn, &list, c, unlock.is_some())?,
    };
    let mut ch = Challenge {
        id: focustrack_sync_proto::new_id(),
        track: c.track.clone(),
        start: db::fmt_time(now),
        limit_mins: c.limit_mins,
        outcome: "running".into(),
        device,
        unlock,
        ..Default::default()
    };
    set_problem(&mut ch, p)?;
    put(conn, PREFIX, &ch.id, &ch)?;
    Ok(ch)
}

pub fn start(conn: &Connection, c: &Choice, now: NaiveDateTime) -> Result<Challenge, String> {
    if !(5..=180).contains(&c.limit_mins) {
        return Err("Choose a time limit between 5 minutes and 3 hours".into());
    }
    begin(conn, c, None, now)
}

/// Another problem of the same difficulty (this one needs a paid account, say).
/// The timer goes on.
pub fn swap(conn: &Connection, id: &str, now: NaiveDateTime) -> Result<Challenge, String> {
    expire(conn, now)?;
    let mut c: Challenge = one(conn, PREFIX, id).ok_or("That challenge no longer exists")?;
    if c.outcome != "running" {
        return Err("That challenge is over".into());
    }
    let choice = Choice {
        track: c.track.clone(),
        difficulties: vec![c.difficulty.clone()],
        ..Default::default()
    };
    let p = pick(conn, &every(conn)?, &choice, c.unlock.is_some())?;
    set_problem(&mut c, p)?;
    put(conn, PREFIX, &c.id, &c)?;
    Ok(c)
}

/// The user says how it went. After the time limit it's "timed out" whatever
/// they say, and an unlock only takes a verified result.
pub fn finish(
    conn: &Connection,
    id: &str,
    outcome: &str,
    now: NaiveDateTime,
) -> Result<Challenge, String> {
    if !matches!(outcome, "accepted" | "not_accepted" | "given_up") {
        return Err("Unknown result".into());
    }
    expire(conn, now)?;
    let mut c: Challenge = one(conn, PREFIX, id).ok_or("That challenge no longer exists")?;
    if c.outcome != "running" {
        return Ok(c); // already finished (time ran out)
    }
    if c.unlock.is_some() && outcome == "accepted" {
        return Err("This one unlocks when LeetCode accepts your solution".into());
    }
    c.outcome = outcome.into();
    c.end = Some(db::fmt_time(now));
    put(conn, PREFIX, &c.id, &c)?;
    Ok(c)
}

/// LeetCode's own result, read by the extension on the user's page after they
/// submitted (#108). A wrong one leaves the challenge running.
pub fn report(
    conn: &Connection,
    item: &str,
    result: &str,
    now: NaiveDateTime,
) -> Result<Option<Challenge>, String> {
    expire(conn, now)?;
    let Some(mut c) = running(&every(conn)?, &me(conn)).filter(|c| c.item == item) else {
        return Ok(None);
    };
    c.last = Some(result.trim().chars().take(40).collect());
    if result.trim().eq_ignore_ascii_case("accepted") {
        c.outcome = "accepted".into();
        c.verified = true;
        c.end = Some(db::fmt_time(now));
    }
    put(conn, PREFIX, &c.id, &c)?;
    Ok(Some(c))
}

// ------------------------------------------------------------ solve to unlock

/// This computer's setting.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", from = "StoredUnlockConfig")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct UnlockConfig {
    pub enabled: bool,
    /// The problems given: any of these difficulties, easiest first.
    pub difficulties: Vec<String>,
    pub topic: String,
    /// Unlocks a day.
    pub per_day: i64,
}

impl Default for UnlockConfig {
    fn default() -> Self {
        UnlockConfig {
            enabled: false,
            difficulties: vec!["easy".into()],
            topic: String::new(),
            per_day: 3,
        }
    }
}

/// The setting as saved, now or by a version before several difficulties
/// (`difficulty`: one of them).
#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
struct StoredUnlockConfig {
    enabled: Option<bool>,
    difficulties: Option<Vec<String>>,
    difficulty: Option<String>,
    topic: Option<String>,
    per_day: Option<i64>,
}

impl From<StoredUnlockConfig> for UnlockConfig {
    fn from(s: StoredUnlockConfig) -> Self {
        let d = UnlockConfig::default();
        UnlockConfig {
            enabled: s.enabled.unwrap_or(d.enabled),
            difficulties: s
                .difficulties
                .or_else(|| s.difficulty.map(|one| vec![one]))
                .unwrap_or(d.difficulties),
            topic: s.topic.unwrap_or(d.topic),
            per_day: s.per_day.unwrap_or(d.per_day),
        }
    }
}

/// The difficulties given, checked and in order (easiest first, once each).
fn clean_difficulties(given: &[String]) -> Result<Vec<String>, String> {
    if given.iter().any(|d| !DIFFICULTIES.contains(&d.as_str())) {
        return Err("Unknown difficulty".into());
    }
    let out: Vec<String> = DIFFICULTIES
        .iter()
        .filter(|d| given.iter().any(|g| g == *d))
        .map(|d| d.to_string())
        .collect();
    if out.is_empty() {
        return Err("Choose at least one difficulty".into());
    }
    Ok(out)
}

pub fn unlock_config(conn: &Connection) -> rusqlite::Result<UnlockConfig> {
    Ok(db::get_setting(conn, UNLOCK_KEY)?
        .and_then(|v| serde_json::from_str(&v).ok())
        .unwrap_or_default())
}

/// While Focus first blocks, anything but turning it off takes its phrase
/// (it's a way around it).
pub fn set_unlock_config(
    conn: &Connection,
    mut c: UnlockConfig,
    phrase: Option<&str>,
    now: NaiveDateTime,
) -> Result<UnlockConfig, String> {
    c.difficulties = clean_difficulties(&c.difficulties)?;
    if !(1..=10).contains(&c.per_day) {
        return Err("Choose 1 to 10 unlocks a day".into());
    }
    let give_up = crate::focusfirst::GIVE_UP_PHRASE;
    let old = unlock_config(conn).map_err(|e| e.to_string())?;
    let blocking = crate::focusfirst::status(conn, now)
        .map_err(|e| e.to_string())?
        .blocking;
    let said = phrase.is_some_and(|p| p.trim().eq_ignore_ascii_case(give_up));
    if blocking && c != old && c.enabled && !said {
        return Err(format!(
            "Focus first is blocking now. Type \"{give_up}\" to change this"
        ));
    }
    let value = serde_json::to_string(&c).map_err(|e| e.to_string())?;
    db::set_setting(conn, UNLOCK_KEY, &value).map_err(|e| e.to_string())?;
    Ok(c)
}

/// What's unlocked on this device right now.
pub fn open_unlocks(conn: &Connection, now: NaiveDateTime) -> rusqlite::Result<Vec<Unlock>> {
    Ok(open_until(conn, now)?.into_iter().map(|(u, _)| u).collect())
}

/// What's unlocked on this device right now, and until when.
pub fn open_until(
    conn: &Connection,
    now: NaiveDateTime,
) -> rusqlite::Result<Vec<(Unlock, NaiveDateTime)>> {
    let me = me(conn);
    Ok(all(conn)?
        .into_iter()
        .filter(|c| c.device == me && c.outcome == "accepted" && c.verified)
        .filter_map(|c| {
            let until = ended(&c)? + Duration::minutes(UNLOCK_OPEN_MINS);
            // Not from the future either (the clock was set back).
            (ended(&c)? <= now && now < until).then_some((c.unlock?, until))
        })
        .collect())
}

/// The challenge running on this device, if any.
pub fn running_here(conn: &Connection) -> Option<Challenge> {
    running(&every(conn).ok()?, &me(conn))
}

/// Unlocks left today, or why there can't be one now.
pub fn unlock_left(conn: &Connection, now: NaiveDateTime) -> Result<i64, String> {
    let cfg = unlock_config(conn).map_err(|e| e.to_string())?;
    if !cfg.enabled {
        return Err("Solve to unlock is off".into());
    }
    let me = me(conn);
    let mine: Vec<Challenge> = every(conn)?
        .into_iter()
        .filter(|c| c.device == me && c.unlock.is_some())
        .collect();
    let today = now.format(db::DAY_FMT).to_string();
    let used = mine
        .iter()
        .filter(|c| c.outcome == "accepted" && c.start.starts_with(&today))
        .count() as i64;
    if used >= cfg.per_day {
        return Err("No unlocks left today".into());
    }
    let failed = mine
        .iter()
        .filter(|c| !matches!(c.outcome.as_str(), "accepted" | "running"))
        .filter_map(ended)
        .max();
    if let Some(next) = failed.map(|e| e + Duration::minutes(COOLDOWN_MINS)) {
        let wait = (next - now).num_minutes() + 1;
        if now < next {
            return Err(format!("You can try again in {wait} minutes"));
        }
    }
    Ok(cfg.per_day - used)
}

/// Starts the challenge that would unlock `u` (or gives the one already running).
pub fn start_unlock(conn: &Connection, u: Unlock, now: NaiveDateTime) -> Result<Challenge, String> {
    expire(conn, now)?;
    if let Some(c) = running(&every(conn)?, &me(conn)) {
        return match c.unlock {
            Some(_) => Ok(c),
            None => Err("A challenge is already running. Finish it first.".into()),
        };
    }
    unlock_left(conn, now)?;
    let cfg = unlock_config(conn).map_err(|e| e.to_string())?;
    let choice = Choice {
        track: "leetcode".into(),
        item: None,
        difficulties: cfg.difficulties,
        topic: Some(cfg.topic),
        limit_mins: UNLOCK_LIMIT_MINS,
    };
    begin(conn, &choice, Some(u), now)
}

/// Focus first's blocks without what's unlocked now; LeetCode itself stays
/// reachable while solving to unlock is on.
pub fn open_up(
    conn: &Connection,
    p: &mut BlockPreview,
    now: NaiveDateTime,
) -> rusqlite::Result<()> {
    let mut sites: Vec<String> = Vec::new();
    let mut apps: Vec<String> = Vec::new();
    if unlock_config(conn)?.enabled {
        sites.push("leetcode.com".into());
    }
    for u in open_unlocks(conn, now)? {
        if u.kind == "app" {
            apps.push(u.key);
        } else {
            sites.push(u.key);
        }
    }
    let covers = |b: &str| {
        sites
            .iter()
            .any(|s| s == b || s.ends_with(&format!(".{b}")))
    };
    p.blocked_sites.retain(|b| !covers(b));
    p.blocked_apps
        .retain(|a| !apps.contains(&a.exe_name.to_ascii_lowercase()));
    if p.mode == "allow_only" {
        p.allowed_sites.extend(sites);
        let app = |exe: String| crate::profiles::AppRef {
            name: crate::platform::pretty_exe_name(&exe),
            exe_name: exe,
            category: "Other".into(),
            path: None,
        };
        p.allowed_apps.extend(apps.into_iter().map(app));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(h: u32, m: u32) -> NaiveDateTime {
        chrono::NaiveDate::from_ymd_opt(2026, 12, 3)
            .unwrap()
            .and_hms_opt(h, m, 0)
            .unwrap()
    }

    fn want(difficulty: &str, topic: &str) -> Choice {
        Choice {
            track: "leetcode".into(),
            difficulties: vec![difficulty.into()],
            topic: Some(topic.into()),
            limit_mins: 30,
            ..Default::default()
        }
    }

    #[test]
    fn the_list_is_sound() {
        let items = built_in("leetcode");
        assert!(items.len() > 1500, "{}", items.len());
        let ids: HashSet<_> = items.iter().map(|i| &i.id).collect();
        assert_eq!(ids.len(), items.len(), "no item twice");
        for p in items {
            assert_eq!(slug(&p.id).as_ref(), Some(&p.id));
            assert!(!p.title.is_empty(), "{}", p.id);
            assert!(["easy", "medium", "hard"].contains(&p.difficulty.as_str()));
        }
    }

    #[test]
    fn random_respects_filters_and_avoids_repeats() {
        let conn = db::open_in_memory().unwrap();
        let all = built_in("leetcode");
        let c = want("hard", "Backtracking");
        let wanted = all.iter().filter(|p| c.matches(p)).count();
        assert!(wanted > 3);
        let mut seen = HashSet::new();
        for n in 0..wanted as i64 {
            let t = at(8, 0) + Duration::minutes(n);
            let x = start(&conn, &c, t).unwrap();
            assert_eq!(x.difficulty, "hard");
            assert!(x.url.starts_with("https://leetcode.com/problems/"));
            assert!(seen.insert(x.item.clone()), "repeated {}", x.item);
            finish(&conn, &x.id, "accepted", t).unwrap();
        }
        // All tried: it still works. One at a time.
        start(&conn, &c, at(13, 0)).unwrap();
        assert!(start(&conn, &want("easy", ""), at(13, 1)).is_err());
    }

    #[test]
    fn time_runs_out_and_results_stay_unverified() {
        let conn = db::open_in_memory().unwrap();
        assert!(start(&conn, &want("easy", "No such topic"), at(9, 0)).is_err());
        let mut c = want("", "");
        c.item = Some("two-sum".into());
        let a = start(&conn, &c, at(9, 0)).unwrap();
        assert!(expire(&conn, at(9, 29)).unwrap().is_empty());
        // Claimed too late.
        let late = finish(&conn, &a.id, "accepted", at(9, 45)).unwrap();
        assert_eq!(late.outcome, "timed_out");
        assert_eq!(late.end.as_deref(), Some("2026-12-03 09:30:00"));
        let b = start(&conn, &c, at(10, 0)).unwrap();
        let b = finish(&conn, &b.id, "accepted", at(10, 12)).unwrap();
        assert!(!b.verified);
        assert!(finish(&conn, &b.id, "cheated", at(10, 13)).is_err());
        let o = overview(&conn).unwrap();
        assert!(o.active.is_none());
        assert_eq!(o.history.len(), 2);
        let found = find(&conn, &want("easy", ""), "two sum").unwrap();
        let two = found
            .items
            .iter()
            .find(|i| i.problem.id == "two-sum")
            .unwrap();
        assert!(two.solved && two.attempts == 2);
        // The time counts as study.
        let s = crate::study::overview(&conn, at(0, 0).date()).unwrap();
        assert_eq!(s.today_secs, (30 + 12) * 60);
    }

    #[test]
    fn own_problems_join_the_pool() {
        let conn = db::open_in_memory().unwrap();
        for bad in [
            "https://evil.com/leetcode.com/problems/x/",
            "https://example.com/a",
            "",
            "a b",
            "two-sum",
        ] {
            assert!(add(&conn, bad, "", "easy", &[]).is_err(), "{bad}");
        }
        let link = "https://leetcode.com/problems/my-new-one/description/?x=1";
        let p = add(&conn, link, "", "hard", &["Mine".into()]).unwrap();
        assert_eq!(
            (p.id.as_str(), p.title.as_str()),
            ("my-new-one", "My New One")
        );
        let c = start(&conn, &want("hard", "Mine"), at(9, 0)).unwrap();
        assert_eq!(c.url, "https://leetcode.com/problems/my-new-one/");
        remove(&conn, "my-new-one").unwrap();
        assert_eq!(find(&conn, &want("", ""), "my new").unwrap().total, 0);
    }

    #[test]
    fn solving_unlocks_one_thing_for_ten_minutes() {
        let conn = db::open_in_memory().unwrap();
        let yt = || Unlock {
            kind: "site".into(),
            key: "youtube.com".into(),
            name: "youtube.com".into(),
        };
        assert!(start_unlock(&conn, yt(), at(9, 0)).is_err(), "off at first");
        let on = UnlockConfig {
            enabled: true,
            per_day: 2,
            ..Default::default()
        };
        set_unlock_config(&conn, on.clone(), None, at(8, 0)).unwrap();
        let c = start_unlock(&conn, yt(), at(9, 0)).unwrap();
        assert_eq!((c.limit_mins, c.difficulty.as_str()), (20, "easy"));
        let same = start_unlock(&conn, yt(), at(9, 1)).unwrap();
        assert_eq!(same.id, c.id, "the same one");
        // Not by one's word, and not with another problem.
        assert!(finish(&conn, &c.id, "accepted", at(9, 2)).is_err());
        let other = report(&conn, "another-problem", "Accepted", at(9, 2)).unwrap();
        assert!(other.is_none());
        let r = report(&conn, &c.item, "Wrong Answer", at(9, 3)).unwrap();
        assert_eq!(r.unwrap().outcome, "running");
        let s = swap(&conn, &c.id, at(9, 4)).unwrap();
        assert!(s.item != c.item && s.start == c.start, "the timer goes on");
        let r = report(&conn, &s.item, "Accepted", at(9, 10)).unwrap();
        assert!(r.unwrap().verified);

        let blocked = |t: NaiveDateTime| {
            let sites = ["youtube.com", "reddit.com", "leetcode.com"];
            let mut p = BlockPreview {
                mode: "block".into(),
                blocked_sites: sites.map(String::from).to_vec(),
                ..Default::default()
            };
            open_up(&conn, &mut p, t).unwrap();
            p.blocked_sites
        };
        assert_eq!(blocked(at(9, 15)), vec!["reddit.com".to_string()]);
        assert_eq!(blocked(at(9, 20)).len(), 2, "over after ten minutes");
        assert_eq!(blocked(at(9, 5)).len(), 2, "nor with the clock set back");

        // Failing: a wait before the next try. Two a day.
        let c = start_unlock(&conn, yt(), at(10, 0)).unwrap();
        let late = report(&conn, &c.item, "Accepted", at(10, 21)).unwrap();
        assert!(late.is_none(), "too late");
        let e = start_unlock(&conn, yt(), at(10, 25)).unwrap_err();
        assert!(e.contains("try again"), "{e}");
        let c = start_unlock(&conn, yt(), at(10, 31)).unwrap();
        report(&conn, &c.item, "accepted", at(10, 40)).unwrap();
        let e = start_unlock(&conn, yt(), at(11, 0)).unwrap_err();
        assert!(e.contains("No unlocks left"), "{e}");

        // While Focus first blocks, changing this takes its phrase.
        let ff = crate::focusfirst::Config {
            enabled: true,
            ..Default::default()
        };
        crate::focusfirst::set(&conn, ff, None, at(8, 0)).unwrap();
        let more = UnlockConfig {
            per_day: 9,
            ..on.clone()
        };
        assert!(set_unlock_config(&conn, more.clone(), None, at(12, 0)).is_err());
        set_unlock_config(&conn, more, Some("i want to give up"), at(12, 0)).unwrap();
        let off = UnlockConfig {
            enabled: false,
            ..on
        };
        set_unlock_config(&conn, off, None, at(12, 0)).unwrap();
    }

    #[test]
    fn unlocking_can_give_any_mix_of_difficulties() {
        let conn = db::open_in_memory().unwrap();
        let config = |d: &[&str]| UnlockConfig {
            enabled: true,
            per_day: 10,
            difficulties: d.iter().map(|x| x.to_string()).collect(),
            ..Default::default()
        };
        // Checked, deduplicated and kept easiest first.
        let saved =
            set_unlock_config(&conn, config(&["hard", "easy", "hard"]), None, at(8, 0)).unwrap();
        assert_eq!(saved.difficulties, ["easy", "hard"]);
        assert_eq!(unlock_config(&conn).unwrap().difficulties, ["easy", "hard"]);
        assert!(set_unlock_config(&conn, config(&[]), None, at(8, 0))
            .unwrap_err()
            .contains("at least one"));
        assert!(set_unlock_config(&conn, config(&["impossible"]), None, at(8, 0)).is_err());

        // Medium or hard: never easy. Each problem ends before the next one.
        set_unlock_config(&conn, config(&["medium", "hard"]), None, at(8, 0)).unwrap();
        let mut seen = HashSet::new();
        for i in 0..8u32 {
            let site = Unlock {
                kind: "site".into(),
                key: format!("site{i}.com"),
                name: format!("site{i}.com"),
            };
            let c = start_unlock(&conn, site, at(9, i * 5)).unwrap();
            assert!(
                c.difficulty == "medium" || c.difficulty == "hard",
                "{}",
                c.difficulty
            );
            seen.insert(c.difficulty.clone());
            report(&conn, &c.item, "Accepted", at(9, i * 5 + 1)).unwrap();
        }
        assert!(!seen.contains("easy"));
    }

    #[test]
    fn a_setting_saved_with_one_difficulty_still_reads() {
        let conn = db::open_in_memory().unwrap();
        db::set_setting(
            &conn,
            UNLOCK_KEY,
            r#"{"enabled":true,"difficulty":"medium","topic":"Graphs","perDay":2}"#,
        )
        .unwrap();
        let c = unlock_config(&conn).unwrap();
        assert_eq!(
            (
                c.enabled,
                c.difficulties.as_slice(),
                c.topic.as_str(),
                c.per_day
            ),
            (true, ["medium".to_string()].as_slice(), "Graphs", 2)
        );
        // Unknown or missing fields fall back to the defaults.
        db::set_setting(&conn, UNLOCK_KEY, r#"{"enabled":true}"#).unwrap();
        assert_eq!(unlock_config(&conn).unwrap().difficulties, ["easy"]);
    }

    #[test]
    fn no_difficulty_given_means_any() {
        let p = |d: &str| Problem {
            difficulty: d.into(),
            ..Default::default()
        };
        let any = Choice::default();
        assert!(DIFFICULTIES.iter().all(|d| any.matches(&p(d))));
        let two = Choice {
            difficulties: vec!["easy".into(), "hard".into()],
            ..Default::default()
        };
        assert!(two.matches(&p("hard")) && !two.matches(&p("medium")));
    }
}
