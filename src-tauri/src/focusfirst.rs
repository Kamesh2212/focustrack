//! "Focus first": every day, distracting apps and websites stay blocked until
//! you've done a set amount of productive work (productive-category time on
//! any synced device). The setting syncs to every device, so the phone blocks
//! too. Turning it off, loosening it or skipping a day takes "I want to give up".

use crate::analytics;
use crate::db;
use crate::profiles::BlockPreview;
use chrono::{Datelike, NaiveDateTime, Weekday};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};

const KEY: &str = "focus_first";
/// What loosening or skipping Focus first (or quitting meanwhile) takes.
pub const GIVE_UP_PHRASE: &str = "I want to give up";

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Config {
    pub enabled: bool,
    /// Productive minutes that unlock the rest of the day.
    pub mins: u32,
    /// Blocking profile (its record ID, the same on every device).
    pub profile: Option<String>,
    pub weekdays_only: bool,
    /// The day it was skipped ("2026-11-29"), if any.
    #[serde(default)]
    pub skipped_day: Option<String>,
    /// The devices it applies on (their sync IDs); empty: every device.
    #[serde(default)]
    pub devices: Vec<String>,
}

impl Default for Config {
    fn default() -> Config {
        Config {
            enabled: false,
            mins: 120,
            profile: Some(focustrack_sync_proto::name_id("profile", "Study Mode")),
            weekdays_only: false,
            skipped_day: None,
            devices: Vec::new(),
        }
    }
}

impl Config {
    /// True if `new` asks less of you than `self` does.
    fn looser(&self, new: &Config) -> bool {
        (self.enabled && !new.enabled)
            || new.mins < self.mins
            || (new.weekdays_only && !self.weekdays_only)
            || new.profile != self.profile
            // Fewer devices than before (all → some, or one taken off).
            || (!new.devices.is_empty()
                && (self.devices.is_empty() || self.devices.iter().any(|d| !new.devices.contains(d))))
    }

    /// Whether it applies on the device `me`.
    pub fn on_device(&self, me: &str) -> bool {
        self.devices.is_empty() || self.devices.iter().any(|d| d == me)
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    pub config: Config,
    pub profile_id: Option<i64>,
    pub profile_name: Option<String>,
    /// Productive time today, all devices.
    pub productive_secs: i64,
    pub target_secs: i64,
    /// On, and today is one of its days.
    pub applies_today: bool,
    pub skipped_today: bool,
    /// Distracting apps and sites are blocked right now.
    pub blocking: bool,
}

pub fn load(conn: &Connection) -> rusqlite::Result<Config> {
    let raw: Option<String> = conn
        .query_row(
            "SELECT value FROM shared_settings WHERE key = ?1",
            params![KEY],
            |r| r.get(0),
        )
        .optional()?;
    Ok(raw
        .and_then(|r| serde_json::from_str(&r).ok())
        .unwrap_or_default())
}

fn save(conn: &Connection, c: &Config) -> rusqlite::Result<()> {
    let value = serde_json::to_string(c).unwrap_or_default();
    conn.execute(
        "INSERT INTO shared_settings (key, value, uuid) VALUES (?1, ?2, ?3)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![KEY, value, focustrack_sync_proto::name_id("setting", KEY)],
    )?;
    Ok(())
}

fn is_weekend(day: &str) -> bool {
    analytics::parse_day(day).is_ok_and(|d| matches!(d.weekday(), Weekday::Sat | Weekday::Sun))
}

/// Productive-category time on `day`, every device.
fn productive_secs(conn: &Connection, day: &str) -> rusqlite::Result<i64> {
    let _all = db::device_view(conn, None)?;
    Ok(analytics::productive_split(&analytics::category_usage(conn, day, day)?).0)
}

fn profile_of(conn: &Connection, c: &Config) -> rusqlite::Result<Option<(i64, String)>> {
    if let Some(uuid) = &c.profile {
        if let Some(p) = conn
            .query_row(
                "SELECT id, name FROM block_profiles WHERE uuid = ?1",
                params![uuid],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()?
        {
            return Ok(Some(p));
        }
    }
    conn.query_row(
        "SELECT id, name FROM block_profiles WHERE name = 'Study Mode'",
        [],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )
    .optional()
}

pub fn status(conn: &Connection, now: NaiveDateTime) -> rusqlite::Result<Status> {
    let config = load(conn)?;
    let day = crate::limits::limit_day(conn, now)?;
    let me = db::get_setting(conn, "device_id")?.unwrap_or_default();
    let applies_today =
        config.enabled && config.on_device(&me) && !(config.weekdays_only && is_weekend(&day));
    let skipped_today = config.skipped_day.as_deref() == Some(day.as_str());
    let productive_secs = productive_secs(conn, &day)?;
    let target_secs = config.mins as i64 * 60;
    let profile = profile_of(conn, &config)?;
    Ok(Status {
        blocking: applies_today
            && !skipped_today
            && productive_secs < target_secs
            && profile.is_some(),
        profile_id: profile.as_ref().map(|p| p.0),
        profile_name: profile.map(|p| p.1),
        config,
        productive_secs,
        target_secs,
        applies_today,
        skipped_today,
    })
}

fn phrase_ok(phrase: Option<&str>) -> bool {
    phrase.is_some_and(|p| p.trim().eq_ignore_ascii_case(GIVE_UP_PHRASE))
}

/// Changes the setting. While it's blocking, anything that asks less of you
/// (turning it off, fewer minutes, weekdays only, another profile) needs the phrase.
pub fn set(
    conn: &Connection,
    mut new: Config,
    phrase: Option<&str>,
    now: NaiveDateTime,
) -> Result<Status, String> {
    if !(15..=12 * 60).contains(&new.mins) {
        return Err("Choose between 15 minutes and 12 hours".into());
    }
    new.devices.retain(|d| !d.trim().is_empty());
    new.devices.sort();
    new.devices.dedup();
    if new.devices.len() > 50 {
        return Err("Too many devices".into());
    }
    let st = status(conn, now).map_err(|e| e.to_string())?;
    if st.blocking && st.config.looser(&new) && !phrase_ok(phrase) {
        return Err(format!("Type \"{GIVE_UP_PHRASE}\" to loosen Focus first"));
    }
    new.skipped_day = st.config.skipped_day;
    save(conn, &new).map_err(|e| e.to_string())?;
    status(conn, now).map_err(|e| e.to_string())
}

/// Opens everything for the rest of today (on every device). Needs the phrase.
pub fn skip_today(
    conn: &Connection,
    phrase: Option<&str>,
    now: NaiveDateTime,
) -> Result<Status, String> {
    if !phrase_ok(phrase) {
        return Err(format!(
            "Type \"{GIVE_UP_PHRASE}\" to skip Focus first today"
        ));
    }
    let mut c = load(conn).map_err(|e| e.to_string())?;
    c.skipped_day = Some(crate::limits::limit_day(conn, now).map_err(|e| e.to_string())?);
    save(conn, &c).map_err(|e| e.to_string())?;
    status(conn, now).map_err(|e| e.to_string())
}

/// What to block right now, if anything: the profile's preview.
pub fn blocks(
    conn: &Connection,
    now: NaiveDateTime,
) -> rusqlite::Result<Option<(Status, BlockPreview)>> {
    let st = status(conn, now)?;
    if !st.blocking {
        return Ok(None);
    }
    Ok(st
        .profile_id
        .and_then(|id| crate::focus::preview(conn, id).ok())
        .map(|(_, p)| (st, p)))
}

/// "1h 15m"
pub fn fmt_left(secs: i64) -> String {
    let m = (secs.max(0) + 59) / 60;
    match (m / 60, m % 60) {
        (0, m) => format!("{m}m"),
        (h, 0) => format!("{h}h"),
        (h, m) => format!("{h}h {m}m"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(h: u32) -> NaiveDateTime {
        // A Wednesday, so weekdays-only applies.
        chrono::NaiveDate::from_ymd_opt(2026, 11, 25)
            .unwrap()
            .and_hms_opt(h, 0, 0)
            .unwrap()
    }

    fn code(conn: &Connection, from: u32, to: u32) {
        let (app, _) =
            db::get_or_create_app(conn, "Code.exe", "", || "VS Code".into(), at(from)).unwrap();
        let id = db::insert_usage(conn, app, at(from)).unwrap();
        db::update_span(conn, db::SpanKind::Usage, id, at(from), at(to)).unwrap();
    }

    #[test]
    fn blocks_until_the_productive_time_is_done() {
        let conn = db::open_in_memory().unwrap();
        assert!(!status(&conn, at(9)).unwrap().blocking, "off by default");
        let c = Config {
            enabled: true,
            mins: 60,
            ..Config::default()
        };
        let st = set(&conn, c, None, at(9)).unwrap();
        assert!(st.blocking);
        assert_eq!(st.profile_name.as_deref(), Some("Study Mode"));
        assert!(blocks(&conn, at(9)).unwrap().is_some());

        code(&conn, 9, 10); // an hour in VS Code (Development: productive)
        let st = status(&conn, at(10)).unwrap();
        assert_eq!((st.productive_secs, st.blocking), (3600, false), "earned");
        assert!(blocks(&conn, at(10)).unwrap().is_none());
    }

    #[test]
    fn it_can_apply_on_some_devices_only() {
        let conn = db::open_in_memory().unwrap();
        db::set_setting(&conn, "device_id", "laptop").unwrap();
        let only = |devices: &[&str]| Config {
            enabled: true,
            mins: 60,
            devices: devices.iter().map(|d| d.to_string()).collect(),
            ..Config::default()
        };
        // On the phone only: this laptop doesn't block.
        let st = set(&conn, only(&["phone"]), None, at(9)).unwrap();
        assert!(!st.applies_today && !st.blocking);
        // Adding this laptop is asking more: fine. It blocks here now.
        let st = set(&conn, only(&["phone", "laptop"]), None, at(9)).unwrap();
        assert!(st.blocking);
        // Taking a device off while it blocks needs the phrase; all devices doesn't.
        assert!(set(&conn, only(&["laptop"]), None, at(9)).is_err());
        assert!(set(&conn, only(&[]), None, at(9)).unwrap().blocking);
        assert!(set(&conn, only(&["laptop"]), Some(GIVE_UP_PHRASE), at(9)).is_ok());
    }

    #[test]
    fn loosening_or_skipping_needs_the_phrase_while_blocking() {
        let conn = db::open_in_memory().unwrap();
        let on = Config {
            enabled: true,
            mins: 60,
            ..Config::default()
        };
        set(&conn, on.clone(), None, at(9)).unwrap();
        let off = Config {
            enabled: false,
            ..on.clone()
        };
        assert!(set(&conn, off.clone(), None, at(9)).is_err());
        assert!(set(
            &conn,
            Config {
                mins: 30,
                ..on.clone()
            },
            None,
            at(9)
        )
        .is_err());
        // Asking more of yourself is always fine.
        set(
            &conn,
            Config {
                mins: 90,
                ..on.clone()
            },
            None,
            at(9),
        )
        .unwrap();
        assert!(skip_today(&conn, None, at(9)).is_err());
        let st = skip_today(&conn, Some(GIVE_UP_PHRASE), at(9)).unwrap();
        assert!(st.skipped_today && !st.blocking);
        // Skipped (not blocking): turning it off no longer needs the phrase.
        assert!(!set(&conn, off, None, at(9)).unwrap().config.enabled);
        assert!(
            set(&conn, Config { mins: 5, ..on }, None, at(9)).is_err(),
            "at least 15 minutes"
        );
    }
}
