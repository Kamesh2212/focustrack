//! Study Mode: subjects (#101), tasks (#102) and manual study time (#104).
//!
//! Each subject, task and manual entry is one shared setting
//! (`study.subject:<id>` and so on), so it syncs on its own and the newest edit
//! wins; a deleted one stays as a marker. Sessions name their subject, so a
//! subject keeps its old names (`aliases`): renaming it keeps its history.
//! Subject names used before subjects existed appear by themselves and are
//! only saved once edited.

use crate::analytics::{fmt_day, parse_day};
use crate::db;
use chrono::{Duration, NaiveDate, NaiveDateTime};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{de::DeserializeOwned, Deserialize, Serialize};
use std::collections::{BTreeMap, HashMap, HashSet};

const SUBJECT: &str = "study.subject:";
const TASK: &str = "study.task:";
const ENTRY: &str = "study.entry:";
const MAX_ENTRY_HOURS: i64 = 16;
/// A day counts for the study streak from this much study.
const STREAK_SECS: i64 = 10 * 60;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct Subject {
    pub id: String,
    pub name: String,
    pub color: String,
    /// An emoji.
    pub icon: String,
    pub weekly_goal_mins: Option<i64>,
    pub archived: bool,
    pub aliases: Vec<String>,
    pub deleted: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct Task {
    pub id: String,
    pub subject_id: Option<String>,
    pub title: String,
    /// `YYYY-MM-DD`
    pub due: Option<String>,
    pub notes: String,
    pub done_at: Option<String>,
    pub deleted: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct Entry {
    pub id: String,
    /// `YYYY-MM-DD HH:MM:SS`
    pub start: String,
    pub end: String,
    pub subject_id: Option<String>,
    pub task_id: Option<String>,
    pub note: String,
    pub deleted: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SubjectInfo {
    #[serde(flatten)]
    pub subject: Subject,
    pub today_secs: i64,
    pub week_secs: i64,
    pub total_secs: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskInfo {
    #[serde(flatten)]
    pub task: Task,
    pub total_secs: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EntryInfo {
    #[serde(flatten)]
    pub entry: Entry,
    /// What counts: the part that doesn't overlap tracked or earlier entries.
    pub counted_secs: i64,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct StudyDay {
    pub day: String,
    pub tracked_secs: i64,
    pub manual_secs: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Overview {
    pub subjects: Vec<SubjectInfo>,
    pub tasks: Vec<TaskInfo>,
    /// Newest first.
    pub entries: Vec<EntryInfo>,
    pub today_secs: i64,
    pub week_secs: i64,
    pub week_tracked_secs: i64,
    pub week_manual_secs: i64,
    pub streak_days: i64,
    pub best_streak: i64,
    /// The last 14 days, oldest first.
    pub days: Vec<StudyDay>,
}

pub(crate) fn load<T: DeserializeOwned>(
    conn: &Connection,
    prefix: &str,
) -> rusqlite::Result<Vec<T>> {
    let mut stmt = conn
        .prepare("SELECT value FROM shared_settings WHERE substr(key, 1, ?2) = ?1 ORDER BY key")?;
    let rows = stmt.query_map(params![prefix, prefix.len() as i64], |r| {
        r.get::<_, String>(0)
    })?;
    Ok(rows
        .filter_map(Result::ok)
        .filter_map(|v| serde_json::from_str(&v).ok())
        .collect())
}

pub(crate) fn one<T: DeserializeOwned>(conn: &Connection, prefix: &str, id: &str) -> Option<T> {
    conn.query_row(
        "SELECT value FROM shared_settings WHERE key = ?1",
        params![format!("{prefix}{id}")],
        |r| r.get::<_, String>(0),
    )
    .optional()
    .ok()
    .flatten()
    .and_then(|v| serde_json::from_str(&v).ok())
}

pub(crate) fn put<T: Serialize>(
    conn: &Connection,
    prefix: &str,
    id: &str,
    v: &T,
) -> Result<(), String> {
    let key = format!("{prefix}{id}");
    let value = serde_json::to_string(v).map_err(|e| e.to_string())?;
    conn.execute(
        "INSERT INTO shared_settings (key, value, uuid) VALUES (?1, ?2, ?3)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![key, value, focustrack_sync_proto::name_id("setting", &key)],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

fn id_or_new(id: &str) -> Result<String, String> {
    if id.is_empty() {
        return Ok(focustrack_sync_proto::new_id());
    }
    if id.len() == 36 && id.chars().all(|c| c.is_ascii_hexdigit() || c == '-') {
        Ok(id.to_string())
    } else {
        Err("bad id".into())
    }
}

fn low(s: &str) -> String {
    s.trim().to_lowercase()
}

fn answers_to(s: &Subject, name: &str) -> bool {
    let n = low(name);
    low(&s.name) == n || s.aliases.iter().any(|a| low(a) == n)
}

/// Saved subjects plus those only named in study sessions so far.
pub fn subjects(conn: &Connection) -> rusqlite::Result<Vec<Subject>> {
    let all: Vec<Subject> = load(conn, SUBJECT)?;
    let mut out: Vec<Subject> = all.iter().filter(|s| !s.deleted).cloned().collect();
    let names: Vec<String> = conn
        .prepare(
            "SELECT DISTINCT trim(subject) FROM focus_sessions
             WHERE mode = 'study' AND subject IS NOT NULL AND trim(subject) <> ''
             ORDER BY trim(subject)",
        )?
        .query_map([], |r| r.get(0))?
        .collect::<rusqlite::Result<_>>()?;
    for name in names {
        if all.iter().chain(out.iter()).any(|s| answers_to(s, &name)) {
            continue;
        }
        out.push(Subject {
            id: focustrack_sync_proto::name_id("subject", &low(&name)),
            name,
            color: "#14b8a6".into(),
            icon: "📘".into(),
            ..Default::default()
        });
    }
    out.sort_by_key(|s| (s.archived, low(&s.name)));
    Ok(out)
}

pub fn save_subject(conn: &Connection, mut s: Subject) -> Result<Subject, String> {
    s.name = s.name.trim().to_string();
    if s.name.is_empty() || s.name.chars().count() > 60 {
        return Err("Give the subject a name of up to 60 characters".into());
    }
    if s.color.len() != 7
        || !s.color.starts_with('#')
        || !s.color[1..].chars().all(|c| c.is_ascii_hexdigit())
    {
        s.color = "#14b8a6".into();
    }
    s.icon = s.icon.chars().take(8).collect();
    if s.weekly_goal_mins
        .is_some_and(|m| !(1..=168 * 60).contains(&m))
    {
        return Err("A weekly goal is between 1 minute and 168 hours".into());
    }
    s.id = id_or_new(&s.id)?;
    s.deleted = false;
    let current = subjects(conn).map_err(|e| e.to_string())?;
    if current
        .iter()
        .any(|o| o.id != s.id && answers_to(o, &s.name))
    {
        return Err("You already have a subject with this name".into());
    }
    // Sessions name their subject: keep the old name, so they stay with it.
    if let Some(old) = current.iter().find(|o| o.id == s.id) {
        s.aliases = old.aliases.clone();
        if low(&old.name) != low(&s.name) && !s.aliases.contains(&old.name) {
            s.aliases.push(old.name.clone());
        }
    }
    s.aliases.retain(|a| low(a) != low(&s.name));
    put(conn, SUBJECT, &s.id, &s)?;
    Ok(s)
}

pub fn delete_subject(conn: &Connection, id: &str) -> Result<(), String> {
    let list = subjects(conn).map_err(|e| e.to_string())?;
    let mut s = list
        .into_iter()
        .find(|s| s.id == id)
        .ok_or("That subject no longer exists")?;
    s.deleted = true;
    put(conn, SUBJECT, &s.id, &s)
}

pub fn save_task(conn: &Connection, mut t: Task) -> Result<Task, String> {
    t.title = t.title.trim().to_string();
    if t.title.is_empty() || t.title.chars().count() > 120 {
        return Err("Give the task a title of up to 120 characters".into());
    }
    if t.notes.chars().count() > 4000 {
        return Err("Notes can be at most 4,000 characters".into());
    }
    t.due = t.due.filter(|d| !d.is_empty());
    if let Some(d) = &t.due {
        parse_day(d)?;
    }
    t.id = id_or_new(&t.id)?;
    t.deleted = false;
    put(conn, TASK, &t.id, &t)?;
    Ok(t)
}

pub fn delete_task(conn: &Connection, id: &str) -> Result<(), String> {
    let mut t: Task = one(conn, TASK, id).ok_or("That task no longer exists")?;
    t.deleted = true;
    put(conn, TASK, id, &t)
}

pub fn save_entry(conn: &Connection, mut e: Entry, now: NaiveDateTime) -> Result<Entry, String> {
    let (Some(a), Some(b)) = (db::parse_time(&e.start), db::parse_time(&e.end)) else {
        return Err("Choose a start and an end time".into());
    };
    if b <= a {
        return Err("The end must be after the start".into());
    }
    if b > now + Duration::minutes(1) {
        return Err("Study time can't be in the future".into());
    }
    if b - a > Duration::hours(MAX_ENTRY_HOURS) {
        return Err(format!("One entry can be at most {MAX_ENTRY_HOURS} hours"));
    }
    if e.note.chars().count() > 500 {
        return Err("The note can be at most 500 characters".into());
    }
    e.id = id_or_new(&e.id)?;
    e.deleted = false;
    put(conn, ENTRY, &e.id, &e)?;
    Ok(e)
}

pub fn delete_entry(conn: &Connection, id: &str) -> Result<(), String> {
    let mut e: Entry = one(conn, ENTRY, id).ok_or("That entry no longer exists")?;
    e.deleted = true;
    put(conn, ENTRY, id, &e)
}

type Span = (NaiveDateTime, NaiveDateTime);

/// Time already counted, as separate spans in order.
#[derive(Default)]
struct Covered(BTreeMap<NaiveDateTime, NaiveDateTime>);

impl Covered {
    /// Adds a span; returns how many of its seconds are new.
    fn add(&mut self, (mut a, mut b): Span) -> i64 {
        if b <= a {
            return 0;
        }
        let mut fresh = (b - a).num_seconds();
        let touching: Vec<Span> = self
            .0
            .range(..=b)
            .rev()
            .take_while(|(_, e)| **e >= a)
            .map(|(s, e)| (*s, *e))
            .collect();
        let (from, to) = (a, b);
        for (s, e) in touching {
            fresh -= (e.min(to) - s.max(from)).num_seconds().max(0);
            self.0.remove(&s);
            a = a.min(s);
            b = b.max(e);
        }
        self.0.insert(a, b);
        fresh
    }
}

pub fn overview(conn: &Connection, today: NaiveDate) -> rusqlite::Result<Overview> {
    let subjects = subjects(conn)?;
    let tasks: Vec<Task> = load::<Task>(conn, TASK)?
        .into_iter()
        .filter(|t| !t.deleted)
        .collect();
    let mut entries: Vec<Entry> = load::<Entry>(conn, ENTRY)?
        .into_iter()
        .filter(|e| !e.deleted)
        .collect();
    entries.sort_by(|a, b| (&a.start, &a.id).cmp(&(&b.start, &b.id)));

    let week = fmt_day(crate::progress::monday(today));
    let today_s = fmt_day(today);
    let mut by_subject: HashMap<String, (i64, i64, i64)> = HashMap::new();
    let mut by_task: HashMap<String, i64> = HashMap::new();
    let mut by_day: BTreeMap<String, (i64, i64)> = BTreeMap::new();
    let mut covered = Covered::default();
    let mut count =
        |subject: Option<&str>, task: Option<&str>, day: &str, secs: i64, manual: bool| {
            if secs <= 0 {
                return;
            }
            if let Some(s) = subject {
                let t = by_subject.entry(s.to_string()).or_default();
                t.0 += if day == today_s { secs } else { 0 };
                t.1 += if day >= week.as_str() { secs } else { 0 };
                t.2 += secs;
            }
            if let Some(t) = task {
                *by_task.entry(t.to_string()).or_default() += secs;
            }
            let d = by_day.entry(day.to_string()).or_default();
            if manual {
                d.1 += secs;
            } else {
                d.0 += secs;
            }
        };

    // Tracked sessions first: they always count in full, entries only fill gaps.
    let mut stmt = conn.prepare(
        "SELECT start_time, actual_secs, subject, task, day FROM focus_sessions
         WHERE kind = 'focus' AND mode = 'study' AND actual_secs > 0 ORDER BY start_time, id",
    )?;
    let rows = stmt.query_map([], |r| {
        Ok((
            r.get::<_, String>(0)?,
            r.get::<_, i64>(1)?,
            r.get::<_, Option<String>>(2)?,
            r.get::<_, Option<String>>(3)?,
            r.get::<_, String>(4)?,
        ))
    })?;
    for row in rows {
        let (start, secs, name, task, day) = row?;
        let Some(a) = db::parse_time(&start) else {
            continue;
        };
        let secs = covered.add((a, a + Duration::seconds(secs)));
        let subject = name
            .and_then(|n| subjects.iter().find(|s| answers_to(s, &n)))
            .map(|s| s.id.as_str());
        count(subject, task.as_deref(), &day, secs, false);
    }
    // Timed challenges (#107) were timed by FocusTrack too.
    for c in crate::challenges::all(conn)? {
        let (Some(a), Some(b)) = (
            db::parse_time(&c.start),
            c.end.as_deref().and_then(db::parse_time),
        ) else {
            continue;
        };
        let secs = covered.add((a, b));
        count(None, None, c.start.get(..10).unwrap_or(""), secs, false);
    }
    let mut infos = Vec::new();
    for e in entries {
        let counted = match (db::parse_time(&e.start), db::parse_time(&e.end)) {
            (Some(a), Some(b)) => covered.add((a, b)),
            _ => 0,
        };
        let day = e.start.get(..10).unwrap_or("").to_string();
        count(
            e.subject_id.as_deref(),
            e.task_id.as_deref(),
            &day,
            counted,
            true,
        );
        infos.push(EntryInfo {
            entry: e,
            counted_secs: counted,
        });
    }
    infos.reverse();

    let (mut week_tracked, mut week_manual) = (0, 0);
    for (_, (t, m)) in by_day.range(week.clone()..) {
        week_tracked += t;
        week_manual += m;
    }
    let good: HashSet<NaiveDate> = by_day
        .iter()
        .filter(|(_, (t, m))| t + m >= STREAK_SECS)
        .filter_map(|(d, _)| parse_day(d).ok())
        .collect();
    let first = good.iter().min().copied().unwrap_or(today);
    let (streak_days, best_streak) = crate::progress::runs(&good, today, first);
    let of = |d: &str| by_day.get(d).copied().unwrap_or((0, 0));
    let t = of(&today_s);
    Ok(Overview {
        subjects: subjects
            .into_iter()
            .map(|s| {
                let (today_secs, week_secs, total_secs) =
                    by_subject.get(&s.id).copied().unwrap_or_default();
                SubjectInfo {
                    subject: s,
                    today_secs,
                    week_secs,
                    total_secs,
                }
            })
            .collect(),
        tasks: tasks
            .into_iter()
            .map(|t| TaskInfo {
                total_secs: by_task.get(&t.id).copied().unwrap_or(0),
                task: t,
            })
            .collect(),
        entries: infos.into_iter().take(100).collect(),
        today_secs: t.0 + t.1,
        week_secs: week_tracked + week_manual,
        week_tracked_secs: week_tracked,
        week_manual_secs: week_manual,
        streak_days,
        best_streak,
        days: (0..14)
            .rev()
            .map(|i| {
                let day = fmt_day(today - Duration::days(i));
                let (tracked_secs, manual_secs) = of(&day);
                StudyDay {
                    day,
                    tracked_secs,
                    manual_secs,
                }
            })
            .collect(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(d: u32, h: u32, m: u32) -> NaiveDateTime {
        NaiveDate::from_ymd_opt(2026, 12, d)
            .unwrap()
            .and_hms_opt(h, m, 0)
            .unwrap()
    }

    fn session(conn: &Connection, d: u32, h: u32, mins: i64, subject: &str) {
        conn.execute(
            "INSERT INTO focus_sessions (label, kind, planned_secs, day, start_time, end_time, actual_secs, completed, mode, subject)
             VALUES ('Study', 'focus', ?1, ?2, ?3, ?4, ?1, 1, 'study', ?5)",
            params![
                mins * 60,
                fmt_day(at(d, h, 0).date()),
                db::fmt_time(at(d, h, 0)),
                db::fmt_time(at(d, h, 0) + Duration::minutes(mins)),
                subject
            ],
        )
        .unwrap();
    }

    fn entry(from: NaiveDateTime, to: NaiveDateTime, subject: &str) -> Entry {
        Entry {
            start: db::fmt_time(from),
            end: db::fmt_time(to),
            subject_id: Some(subject.into()),
            ..Default::default()
        }
    }

    #[test]
    fn overlapping_time_counts_once() {
        let mut c = Covered::default();
        assert_eq!(c.add((at(1, 10, 0), at(1, 11, 0))), 3600);
        assert_eq!(c.add((at(1, 10, 30), at(1, 11, 30))), 1800);
        assert_eq!(c.add((at(1, 10, 0), at(1, 11, 30))), 0);
        assert_eq!(c.add((at(1, 13, 0), at(1, 14, 0))), 3600);
        assert_eq!(c.add((at(1, 9, 0), at(1, 15, 0))), 6 * 3600 - 5400 - 3600);
        assert_eq!(c.add((at(1, 15, 0), at(1, 15, 0))), 0);
    }

    #[test]
    fn subjects_keep_their_history_when_renamed_or_deleted() {
        let conn = db::open_in_memory().unwrap();
        session(&conn, 1, 10, 60, "Maths");
        session(&conn, 2, 10, 30, "maths ");
        let list = subjects(&conn).unwrap();
        assert_eq!(list.len(), 1, "{list:?}");
        let mut s = list[0].clone();
        s.name = "Mathematics".into();
        s.weekly_goal_mins = Some(300);
        let s = save_subject(&conn, s).unwrap();
        let o = overview(&conn, at(2, 0, 0).date()).unwrap();
        assert_eq!(o.subjects.len(), 1);
        assert_eq!(o.subjects[0].subject.name, "Mathematics");
        assert_eq!(o.subjects[0].total_secs, 5400);
        assert_eq!(o.subjects[0].today_secs, 1800);
        // The old name still belongs to it; another subject can't take it.
        let twin = Subject {
            name: "MATHS".into(),
            ..Default::default()
        };
        assert!(save_subject(&conn, twin).is_err());
        delete_subject(&conn, &s.id).unwrap();
        assert!(subjects(&conn).unwrap().is_empty(), "it doesn't come back");
    }

    #[test]
    fn manual_time_fills_gaps_and_is_kept_apart() {
        let conn = db::open_in_memory().unwrap();
        session(&conn, 2, 10, 60, "Maths");
        let id = subjects(&conn).unwrap()[0].id.clone();
        let now = at(2, 18, 0);
        // 10:30-12:00 by hand: half an hour of it was tracked already.
        let e = save_entry(&conn, entry(at(2, 10, 30), at(2, 12, 0), &id), now).unwrap();
        let o = overview(&conn, now.date()).unwrap();
        assert_eq!(o.entries[0].counted_secs, 3600);
        assert_eq!((o.week_tracked_secs, o.week_manual_secs), (3600, 3600));
        assert_eq!(o.subjects[0].today_secs, 7200);
        assert_eq!((o.streak_days, o.best_streak), (1, 1));
        assert_eq!(o.days.last().unwrap().manual_secs, 3600);
        delete_entry(&conn, &e.id).unwrap();
        assert_eq!(overview(&conn, now.date()).unwrap().today_secs, 3600);

        for bad in [
            entry(at(2, 12, 0), at(2, 12, 0), &id),
            entry(at(2, 17, 0), at(2, 19, 0), &id),
            entry(at(1, 0, 0), at(1, 17, 0), &id),
        ] {
            assert!(save_entry(&conn, bad, now).is_err());
        }
    }

    #[test]
    fn tasks_are_saved_checked_and_deleted() {
        let conn = db::open_in_memory().unwrap();
        let mut t = save_task(
            &conn,
            Task {
                title: " Read chapter 3 ".into(),
                due: Some("2026-12-10".into()),
                ..Default::default()
            },
        )
        .unwrap();
        assert_eq!(t.title, "Read chapter 3");
        conn.execute(
            "INSERT INTO focus_sessions (label, kind, planned_secs, day, start_time, actual_secs, mode, task)
             VALUES ('x', 'focus', 600, '2026-12-02', '2026-12-02 09:00:00', 600, 'study', ?1)",
            params![t.id],
        )
        .unwrap();
        t.done_at = Some("2026-12-03".into());
        save_task(&conn, t.clone()).unwrap();
        let o = overview(&conn, at(3, 0, 0).date()).unwrap();
        assert_eq!(o.tasks[0].total_secs, 600);
        assert!(o.tasks[0].task.done_at.is_some());
        delete_task(&conn, &t.id).unwrap();
        assert!(overview(&conn, at(3, 0, 0).date())
            .unwrap()
            .tasks
            .is_empty());
        assert!(save_task(&conn, Task::default()).is_err());
        let bad = Task {
            title: "x".into(),
            due: Some("soon".into()),
            ..Default::default()
        };
        assert!(save_task(&conn, bad).is_err());
    }
}
