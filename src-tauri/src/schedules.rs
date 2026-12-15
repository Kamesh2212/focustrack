//! Schedules (#31): block with a profile during set hours, such as Bedtime
//! 23:00–07:00 every night or School 08:00–15:00 on weekdays.
//!
//! The list is a shared setting, so it syncs to every device and the phone
//! blocks too. While a schedule is blocking, changing or removing it takes the
//! stop phrase, like Focus first. A running focus session's own blocking comes
//! first; a schedule comes before Focus first.

use crate::profiles::BlockPreview;
use crate::profiles::STOP_PHRASE;
use crate::shared_store;
use chrono::{Datelike, Duration, NaiveDate, NaiveDateTime, NaiveTime};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};

const KEY: &str = "schedules";
const MAX: usize = 20;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct Schedule {
    /// A record ID, the same on every device.
    #[serde(default)]
    pub id: String,
    pub name: String,
    /// "HH:MM"
    pub start: String,
    /// "HH:MM"; earlier than `start` means it ends the next morning.
    pub end: String,
    /// Seven days, Monday first: the days it starts on.
    pub days: Vec<bool>,
    /// Blocking profile (its record ID).
    pub profile: Option<String>,
    pub enabled: bool,
}

/// A schedule blocking right now.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS), ts(rename = "ScheduleActive"))]
pub struct Active {
    pub id: String,
    pub name: String,
    /// "YYYY-MM-DD HH:MM:SS"
    pub until: String,
    pub profile_id: i64,
    pub profile_name: String,
}

/// A blocking profile to choose from (by its record ID, which syncs).
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct ProfileRef {
    pub uuid: String,
    pub name: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS), ts(export, rename = "ScheduleStatus"))]
pub struct Status {
    pub schedules: Vec<Schedule>,
    pub active: Option<Active>,
    pub profiles: Vec<ProfileRef>,
}

pub fn load(conn: &Connection) -> rusqlite::Result<Vec<Schedule>> {
    Ok(shared_store::get(conn, KEY)?.unwrap_or_default())
}

fn save(conn: &Connection, list: &[Schedule]) -> rusqlite::Result<()> {
    shared_store::set(conn, KEY, &list)
}

fn hm(s: &str) -> Option<NaiveTime> {
    NaiveTime::parse_from_str(s.trim(), "%H:%M").ok()
}

/// The block window that starts on `date`, if the schedule runs that day.
fn window_on(s: &Schedule, date: NaiveDate) -> Option<(NaiveDateTime, NaiveDateTime)> {
    let wd = date.weekday().num_days_from_monday() as usize;
    if !s.days.get(wd).copied().unwrap_or(false) {
        return None;
    }
    let (start, end) = (hm(&s.start)?, hm(&s.end)?);
    let from = date.and_time(start);
    let to = if end > start {
        date.and_time(end)
    } else {
        (date + Duration::days(1)).and_time(end)
    };
    Some((from, to))
}

/// Whether `s` blocks at `now`, and until when.
fn blocks_at(s: &Schedule, now: NaiveDateTime) -> Option<NaiveDateTime> {
    if !s.enabled {
        return None;
    }
    // A window from yesterday evening can still be running this morning.
    [now.date() - Duration::days(1), now.date()]
        .into_iter()
        .filter_map(|d| window_on(s, d))
        .find(|(from, to)| *from <= now && now < *to)
        .map(|(_, to)| to)
}

fn profile(conn: &Connection, uuid: Option<&str>) -> rusqlite::Result<Option<(i64, String)>> {
    let Some(uuid) = uuid else {
        return Ok(None);
    };
    conn.query_row(
        "SELECT id, name FROM block_profiles WHERE uuid = ?1",
        params![uuid],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )
    .optional()
}

/// The schedule blocking right now (the one that ends last, if several do).
pub fn active(conn: &Connection, now: NaiveDateTime) -> rusqlite::Result<Option<Active>> {
    let mut best: Option<Active> = None;
    for s in load(conn)? {
        let Some(until) = blocks_at(&s, now) else {
            continue;
        };
        let Some((profile_id, profile_name)) = profile(conn, s.profile.as_deref())? else {
            continue;
        };
        let until = until.format("%Y-%m-%d %H:%M:%S").to_string();
        if best.as_ref().is_none_or(|b| until > b.until) {
            best = Some(Active {
                id: s.id,
                name: s.name,
                until,
                profile_id,
                profile_name,
            });
        }
    }
    Ok(best)
}

pub fn status(conn: &Connection, now: NaiveDateTime) -> rusqlite::Result<Status> {
    let profiles = conn
        .prepare("SELECT uuid, name FROM block_profiles WHERE uuid IS NOT NULL ORDER BY id")?
        .query_map([], |r| {
            Ok(ProfileRef {
                uuid: r.get(0)?,
                name: r.get(1)?,
            })
        })?
        .collect::<rusqlite::Result<_>>()?;
    Ok(Status {
        schedules: load(conn)?,
        active: active(conn, now)?,
        profiles,
    })
}

fn validate(conn: &Connection, s: &mut Schedule) -> Result<(), String> {
    s.name = s.name.trim().to_string();
    if s.name.is_empty() || s.name.chars().count() > 40 {
        return Err("Give each schedule a short name".into());
    }
    let (Some(start), Some(end)) = (hm(&s.start), hm(&s.end)) else {
        return Err(format!("{}: times look like 23:00", s.name));
    };
    if start == end {
        return Err(format!("{}: the start and end times are the same", s.name));
    }
    s.start = start.format("%H:%M").to_string();
    s.end = end.format("%H:%M").to_string();
    if s.days.len() != 7 || !s.days.iter().any(|d| *d) {
        return Err(format!("{}: choose at least one day", s.name));
    }
    if profile(conn, s.profile.as_deref())
        .map_err(|e| e.to_string())?
        .is_none()
    {
        return Err(format!("{}: choose what to block", s.name));
    }
    if s.id.trim().is_empty() {
        s.id = focustrack_sync_proto::new_id();
    }
    Ok(())
}

/// Replaces the list. While a schedule is blocking, changing or removing that
/// schedule takes the stop phrase.
pub fn set(
    conn: &Connection,
    mut list: Vec<Schedule>,
    phrase: Option<&str>,
    now: NaiveDateTime,
) -> Result<Status, String> {
    if list.len() > MAX {
        return Err(format!("At most {MAX} schedules"));
    }
    for s in &mut list {
        validate(conn, s)?;
    }
    let old = load(conn).map_err(|e| e.to_string())?;
    let on = old.iter().filter(|s| blocks_at(s, now).is_some());
    let loosened = on.clone().any(|s| !list.contains(s));
    if loosened && !phrase.is_some_and(|p| p.trim().eq_ignore_ascii_case(STOP_PHRASE)) {
        let name = on.map(|s| s.name.as_str()).next().unwrap_or("A schedule");
        return Err(format!(
            "{name} is blocking now. Type \"{STOP_PHRASE}\" to change it"
        ));
    }
    save(conn, &list).map_err(|e| e.to_string())?;
    status(conn, now).map_err(|e| e.to_string())
}

/// Blocking that applies without a focus session: a schedule, Focus first
/// until the day's productive time is done, or both at once.
pub struct Standing {
    /// "Bedtime (until 07:00)", "Focus first"
    pub label: String,
    /// The later end when both block.
    pub until: NaiveDateTime,
    /// For the phone's block screen.
    pub note: Option<String>,
    /// Everything blocked now.
    pub preview: BlockPreview,
    /// `schedule` (also when Focus first blocks too) | `focus_first`
    pub kind: &'static str,
    pub name: String,
    /// What `preview` is made of, each with its profile's categories (the
    /// phone also blocks well-known apps in them).
    pub parts: Vec<(Vec<String>, BlockPreview)>,
}

fn categories_of(conn: &Connection, profile_id: Option<i64>) -> Vec<String> {
    profile_id
        .and_then(|id| crate::profiles::get(conn, id).ok().flatten())
        .map(|p| p.categories)
        .unwrap_or_default()
}

pub fn standing(conn: &Connection, now: NaiveDateTime) -> rusqlite::Result<Option<Standing>> {
    let first = focus_first(conn, now)?;
    let Some(mut s) = scheduled(conn, now)? else {
        return Ok(first);
    };
    // A schedule adds to Focus first: a lax one can't take its place.
    if let Some(f) = first {
        s.until = s.until.max(f.until);
        s.note = match (s.note, f.note) {
            (Some(a), Some(b)) => Some(format!("{a} {b}")),
            (a, b) => a.or(b),
        };
        s.preview = s.preview.combined(&f.preview);
        s.parts.extend(f.parts);
    }
    Ok(Some(s))
}

fn scheduled(conn: &Connection, now: NaiveDateTime) -> rusqlite::Result<Option<Standing>> {
    let Some(a) = active(conn, now)? else {
        return Ok(None);
    };
    let Ok((_, p)) = crate::profiles::preview(conn, a.profile_id) else {
        return Ok(None);
    };
    let until = NaiveDateTime::parse_from_str(&a.until, "%Y-%m-%d %H:%M:%S").unwrap_or(now);
    Ok(Some(Standing {
        label: format!("{} (until {})", a.name, until.format("%H:%M")),
        until,
        note: Some(format!("{} ends at {}.", a.name, until.format("%H:%M"))),
        parts: vec![(categories_of(conn, Some(a.profile_id)), p.clone())],
        preview: p,
        kind: "schedule",
        name: a.name,
    }))
}

fn focus_first(conn: &Connection, now: NaiveDateTime) -> rusqlite::Result<Option<Standing>> {
    let Some((st, mut p)) = crate::focusfirst::blocks(conn, now)? else {
        return Ok(None);
    };
    // Solved to unlock: open for a while (this computer only).
    crate::challenges::open_up(conn, &mut p, now)?;
    let midnight = (now.date() + Duration::days(1))
        .and_hms_opt(0, 0, 0)
        .unwrap_or(now);
    Ok(Some(Standing {
        label: "Focus first".into(),
        until: midnight,
        note: Some(format!(
            "Do {} more productive work (on any of your devices) and it opens.",
            crate::focusfirst::fmt_left(st.target_secs - st.productive_secs)
        )),
        parts: vec![(categories_of(conn, st.profile_id), p.clone())],
        preview: p,
        kind: "focus_first",
        name: "Focus first".into(),
    }))
}

/// A schedule or Focus first that is blocking now can't be got round through
/// its profile: while it blocks, the profile may only get stricter. `new` is
/// `None` to delete it. The schedule or Focus first itself can still be changed
/// or skipped with its phrase, so there is always a way back.
pub fn check_profile_change(
    conn: &Connection,
    id: i64,
    new: Option<&crate::profiles::Profile>,
    now: NaiveDateTime,
) -> Result<(), String> {
    let mut using = None;
    for s in load(conn).map_err(|e| e.to_string())? {
        if blocks_at(&s, now).is_some()
            && profile(conn, s.profile.as_deref())
                .map_err(|e| e.to_string())?
                .is_some_and(|p| p.0 == id)
        {
            using = Some(s.name);
        }
    }
    if using.is_none() {
        let first = crate::focusfirst::status(conn, now).map_err(|e| e.to_string())?;
        if first.blocking && first.profile_id == Some(id) {
            using = Some("Focus first".into());
        }
    }
    let Some(name) = using else {
        return Ok(());
    };
    let old = crate::profiles::get(conn, id).map_err(|e| e.to_string())?;
    let looser = match (old, new) {
        (Some(old), Some(new)) => {
            // Something in `a` that `b` no longer has.
            let dropped = |a: &[String], b: &[String]| {
                let has = |v: &str| b.iter().any(|x| x.trim().eq_ignore_ascii_case(v));
                a.iter().map(|v| v.trim()).any(|v| !v.is_empty() && !has(v))
            };
            old.mode != new.mode
                || [
                    (&old.categories, &new.categories),
                    (&old.apps, &new.apps),
                    (&old.sites, &new.sites),
                ]
                .into_iter()
                .any(|(o, n)| {
                    // Blocking less, or (allow-only) allowing more.
                    if old.mode == "allow_only" {
                        dropped(n, o)
                    } else {
                        dropped(o, n)
                    }
                })
        }
        _ => true,
    };
    if looser {
        return Err(format!(
            "{name} is blocking with this profile now. Until it stops, the profile can't be loosened or deleted"
        ));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(d: u32, h: u32, m: u32) -> NaiveDateTime {
        // 2026-11-23 is a Monday.
        NaiveDate::from_ymd_opt(2026, 11, d)
            .unwrap()
            .and_hms_opt(h, m, 0)
            .unwrap()
    }

    fn study(conn: &Connection) -> Option<String> {
        conn.query_row(
            "SELECT uuid FROM block_profiles WHERE name = 'Study Mode'",
            [],
            |r| r.get(0),
        )
        .ok()
    }

    fn sched(
        name: &str,
        start: &str,
        end: &str,
        days: [bool; 7],
        profile: Option<String>,
    ) -> Schedule {
        Schedule {
            id: String::new(),
            name: name.into(),
            start: start.into(),
            end: end.into(),
            days: days.to_vec(),
            profile,
            enabled: true,
        }
    }

    #[test]
    fn a_blocking_schedules_profile_can_only_get_stricter() {
        let conn = crate::db::open_in_memory().unwrap();
        let mut p = crate::profiles::Profile {
            id: None,
            name: "Nights".into(),
            mode: "block".into(),
            categories: vec![],
            apps: vec![],
            sites: vec!["reddit.com".into()],
            unblock_on_breaks: false,
            end_early: "allow".into(),
            builtin: false,
        };
        let id = crate::profiles::save(&conn, &p).unwrap();
        p.id = Some(id);
        let uuid = crate::profiles::uuid(&conn, id).unwrap();
        set(
            &conn,
            vec![sched("School", "08:00", "15:00", [true; 7], uuid)],
            None,
            at(23, 7, 0),
        )
        .unwrap();
        let check = |new, t| check_profile_change(&conn, id, new, t);

        let mut stricter = p.clone();
        stricter.sites.push("youtube.com".into());
        let mut looser = p.clone();
        looser.sites.clear();
        assert_eq!(check(Some(&stricter), at(23, 9, 0)), Ok(()));
        assert!(check(Some(&looser), at(23, 9, 0)).is_err());
        assert!(check(None, at(23, 9, 0)).is_err());
        // Outside its hours it's an ordinary profile.
        assert_eq!(check(Some(&looser), at(23, 16, 0)), Ok(()));
        assert_eq!(check(None, at(23, 16, 0)), Ok(()));
    }

    #[test]
    fn schedules_block_in_their_hours_including_overnight() {
        let conn = crate::db::open_in_memory().unwrap();
        let p = study(&conn);
        let weekdays = [true, true, true, true, true, false, false];
        let st = set(
            &conn,
            vec![
                sched("Bedtime", "23:00", "07:00", [true; 7], p.clone()),
                sched("School", "08:00", "15:00", weekdays, p.clone()),
            ],
            None,
            at(23, 7, 30),
        )
        .unwrap();
        assert!(st.schedules.iter().all(|s| s.id.len() == 36), "IDs given");
        let on = |t| active(&conn, t).unwrap().map(|a| (a.name, a.until));
        assert_eq!(on(at(23, 7, 30)), None);
        assert_eq!(
            on(at(23, 9, 0)),
            Some(("School".into(), "2026-11-23 15:00:00".into()))
        );
        assert_eq!(on(at(28, 9, 0)), None, "not on Saturdays");
        assert_eq!(
            on(at(23, 23, 30)),
            Some(("Bedtime".into(), "2026-11-24 07:00:00".into()))
        );
        // Sunday night's bedtime still runs on Monday morning.
        assert_eq!(on(at(30, 6, 59)).map(|a| a.0), Some("Bedtime".to_string()));
        let s = standing(&conn, at(23, 23, 30)).unwrap().unwrap();
        assert_eq!(
            (s.kind, s.label.as_str()),
            ("schedule", "Bedtime (until 07:00)")
        );
        assert!(standing(&conn, at(23, 20, 0)).unwrap().is_none());
    }

    #[test]
    fn a_schedule_adds_to_focus_first() {
        let conn = crate::db::open_in_memory().unwrap();
        let profile = |name: &str, site: &str| {
            let p = crate::profiles::Profile {
                id: None,
                name: name.into(),
                mode: "block".into(),
                categories: vec![],
                apps: vec![],
                sites: vec![site.into()],
                unblock_on_breaks: false,
                end_early: "allow".into(),
                builtin: false,
            };
            let id = crate::profiles::save(&conn, &p).unwrap();
            crate::profiles::uuid(&conn, id).unwrap()
        };
        let (mornings, lax) = (profile("Mornings", "a.com"), profile("Lax", "b.com"));
        let now = at(23, 9, 0);
        let config = crate::focusfirst::Config {
            enabled: true,
            profile: mornings,
            ..Default::default()
        };
        crate::focusfirst::set(&conn, config, None, now).unwrap();
        set(
            &conn,
            vec![sched("School", "08:00", "15:00", [true; 7], lax)],
            None,
            at(23, 7, 0),
        )
        .unwrap();

        let s = standing(&conn, now).unwrap().unwrap();
        assert_eq!(s.kind, "schedule");
        assert_eq!(s.preview.blocked_sites, ["a.com", "b.com"]);
        assert_eq!(s.until, at(24, 0, 0), "Focus first outlasts it");
        // After the schedule, Focus first alone.
        let s = standing(&conn, at(23, 16, 0)).unwrap().unwrap();
        assert_eq!(s.kind, "focus_first");
        assert_eq!(s.preview.blocked_sites, ["a.com"]);
    }

    #[test]
    fn changing_a_schedule_while_it_blocks_takes_the_phrase() {
        let conn = crate::db::open_in_memory().unwrap();
        let p = study(&conn);
        let night = at(24, 23, 30);
        let list = set(
            &conn,
            vec![sched("Bedtime", "23:00", "07:00", [true; 7], p.clone())],
            None,
            at(24, 12, 0),
        )
        .unwrap()
        .schedules;
        // Adding another schedule is fine; turning Bedtime off isn't, without the phrase.
        let mut more = list.clone();
        more.push(sched("Lunch", "12:00", "13:00", [true; 7], p.clone()));
        let more = set(&conn, more, None, night).unwrap().schedules;
        let mut off = more.clone();
        off[0].enabled = false;
        let e = set(&conn, off.clone(), None, night).unwrap_err();
        assert!(e.contains(STOP_PHRASE), "{e}");
        assert!(set(&conn, vec![], None, night).is_err(), "nor removing it");
        set(&conn, off, Some(STOP_PHRASE), night).unwrap();
        assert!(active(&conn, night).unwrap().is_none());

        // Checks
        assert!(set(
            &conn,
            vec![sched("X", "9:00", "9:00", [true; 7], p.clone())],
            None,
            night
        )
        .is_err());
        assert!(set(
            &conn,
            vec![sched("X", "09:00", "10:00", [false; 7], p.clone())],
            None,
            night
        )
        .is_err());
        assert!(set(
            &conn,
            vec![sched("X", "09:00", "10:00", [true; 7], None)],
            None,
            night
        )
        .is_err());
        assert!(set(
            &conn,
            vec![sched("X", "25:00", "10:00", [true; 7], p)],
            None,
            night
        )
        .is_err());
    }
}
