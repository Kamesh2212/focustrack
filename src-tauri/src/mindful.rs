//! Mindful friction (#32): a pause before distracting apps and websites, and
//! an urge counter.
//!
//! **Pause.** With it on, opening (or switching to) an app or website in a
//! distracting category first shows a short breathing pause: "Do you really
//! want to open it?". Opening it anyway lets it be for a while; "Not now" puts
//! it away. The setting syncs. Desktop apps get a pause window (`pause.rs`),
//! websites a pause page in the browser extension, phone apps the block screen
//! in pause mode.
//!
//! **Urges.** Every time you reach for something that's blocked (a limit, a
//! focus session, a schedule, Focus first) or paused, it's counted, with what
//! happened: blocked, let go ("Not now") or opened anyway. Reports shows them.
//! Kept on this device.

use chrono::NaiveDateTime;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};

const KEY: &str = "pause";
/// The same thing reaching for the same outcome within this many seconds is one urge.
const SAME_URGE_SECS: i64 = 60;
pub const OUTCOMES: &[&str] = &["blocked", "resisted", "opened"];

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PauseConfig {
    pub enabled: bool,
    /// How long the breathing pause lasts before "Open" works.
    pub secs: u32,
    /// After opening anyway, no pause for this long.
    pub allow_mins: u32,
}

impl Default for PauseConfig {
    fn default() -> PauseConfig {
        PauseConfig {
            enabled: false,
            secs: 10,
            allow_mins: 15,
        }
    }
}

pub fn load(conn: &Connection) -> rusqlite::Result<PauseConfig> {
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

pub fn set(conn: &Connection, c: PauseConfig) -> Result<PauseConfig, String> {
    if !(3..=60).contains(&c.secs) {
        return Err("The pause lasts between 3 and 60 seconds".into());
    }
    if !(1..=120).contains(&c.allow_mins) {
        return Err("Choose between 1 minute and 2 hours".into());
    }
    conn.execute(
        "INSERT INTO shared_settings (key, value, uuid) VALUES (?1, ?2, ?3)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![
            KEY,
            serde_json::to_string(&c).unwrap_or_default(),
            focustrack_sync_proto::name_id("setting", KEY)
        ],
    )
    .map_err(|e| e.to_string())?;
    Ok(c)
}

/// What gets a pause: apps (exe names or Android packages, lowercase) and
/// websites in distracting categories.
pub fn targets(conn: &Connection) -> rusqlite::Result<(Vec<String>, Vec<String>)> {
    let apps = conn
        .prepare(
            "SELECT DISTINCT lower(a.exe_name) FROM applications a
             JOIN categories c ON c.id = a.category_id WHERE c.kind = 'distracting'",
        )?
        .query_map([], |r| r.get(0))?
        .collect::<rusqlite::Result<Vec<String>>>()?;
    let sites = conn
        .prepare(
            "SELECT DISTINCT lower(w.domain) FROM websites w
             JOIN categories c ON c.id = w.category_id WHERE c.kind = 'distracting'",
        )?
        .query_map([], |r| r.get(0))?
        .filter_map(Result::ok)
        .filter(|d: &String| crate::hosts::valid_domain(d))
        .collect();
    Ok((apps, sites))
}

/// An urge to record (from the blocker thread, the extension or the phone).
#[derive(Debug, Clone, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Urge {
    /// `app` | `site`
    pub kind: String,
    /// Exe name, package or domain.
    pub key: String,
    pub name: String,
    /// `blocked` | `resisted` | `opened`
    pub outcome: String,
    #[serde(skip)]
    pub at: Option<NaiveDateTime>,
}

/// Records an urge; the same one again within a minute counts once.
pub fn record(conn: &Connection, u: &Urge, now: NaiveDateTime) -> rusqlite::Result<bool> {
    if !OUTCOMES.contains(&u.outcome.as_str()) || !matches!(u.kind.as_str(), "app" | "site") {
        return Ok(false);
    }
    let at = u.at.unwrap_or(now);
    let key: String = u
        .key
        .trim()
        .to_ascii_lowercase()
        .chars()
        .take(200)
        .collect();
    if key.is_empty() {
        return Ok(false);
    }
    let since = (at - chrono::Duration::seconds(SAME_URGE_SECS))
        .format("%Y-%m-%d %H:%M:%S")
        .to_string();
    let recent: bool = conn
        .prepare("SELECT 1 FROM urges WHERE key = ?1 AND outcome = ?2 AND at > ?3")?
        .exists(params![key, u.outcome, since])?;
    if recent {
        return Ok(false);
    }
    let day = crate::limits::limit_day(conn, at)?;
    conn.execute(
        "INSERT INTO urges (at, day, kind, key, name, outcome) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![
            at.format("%Y-%m-%d %H:%M:%S").to_string(),
            day,
            u.kind,
            key,
            u.name.chars().take(80).collect::<String>(),
            u.outcome
        ],
    )?;
    Ok(true)
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct UrgeTop {
    pub name: String,
    pub kind: String,
    pub count: i64,
}

#[derive(Debug, Clone, Serialize, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub struct UrgeSummary {
    pub blocked: i64,
    pub resisted: i64,
    pub opened: i64,
    /// What you reached for most.
    pub top: Vec<UrgeTop>,
    /// Urges per day, oldest first (days with none left out).
    pub days: Vec<(String, i64)>,
}

pub fn summary(conn: &Connection, from: &str, to: &str) -> rusqlite::Result<UrgeSummary> {
    let mut s = UrgeSummary::default();
    let mut stmt = conn.prepare(
        "SELECT outcome, COUNT(*) FROM urges WHERE day BETWEEN ?1 AND ?2 GROUP BY outcome",
    )?;
    for row in stmt.query_map(params![from, to], |r| {
        Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?))
    })? {
        let (o, n) = row?;
        match o.as_str() {
            "blocked" => s.blocked = n,
            "resisted" => s.resisted = n,
            _ => s.opened = n,
        }
    }
    s.top = conn
        .prepare(
            "SELECT MAX(name), kind, COUNT(*) AS n FROM urges WHERE day BETWEEN ?1 AND ?2
             GROUP BY kind, key ORDER BY n DESC, MAX(name) LIMIT 5",
        )?
        .query_map(params![from, to], |r| {
            Ok(UrgeTop {
                name: r.get(0)?,
                kind: r.get(1)?,
                count: r.get(2)?,
            })
        })?
        .collect::<rusqlite::Result<_>>()?;
    s.days = conn
        .prepare(
            "SELECT day, COUNT(*) FROM urges WHERE day BETWEEN ?1 AND ?2 GROUP BY day ORDER BY day",
        )?
        .query_map(params![from, to], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<rusqlite::Result<_>>()?;
    Ok(s)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(h: u32, m: u32, s: u32) -> NaiveDateTime {
        chrono::NaiveDate::from_ymd_opt(2026, 11, 30)
            .unwrap()
            .and_hms_opt(h, m, s)
            .unwrap()
    }

    fn urge(kind: &str, key: &str, outcome: &str) -> Urge {
        Urge {
            kind: kind.into(),
            key: key.into(),
            name: key.into(),
            outcome: outcome.into(),
            at: None,
        }
    }

    #[test]
    fn urges_are_counted_once_a_minute_per_thing() {
        let conn = crate::db::open_in_memory().unwrap();
        assert!(record(&conn, &urge("app", "Steam.exe", "blocked"), at(9, 0, 0)).unwrap());
        // The blocker closes several of Steam's processes at once: one urge.
        assert!(!record(&conn, &urge("app", "steam.exe", "blocked"), at(9, 0, 20)).unwrap());
        assert!(record(&conn, &urge("app", "steam.exe", "blocked"), at(9, 2, 0)).unwrap());
        assert!(record(&conn, &urge("site", "youtube.com", "resisted"), at(9, 3, 0)).unwrap());
        assert!(record(&conn, &urge("site", "youtube.com", "opened"), at(9, 3, 5)).unwrap());
        assert!(!record(&conn, &urge("site", "x.com", "nope"), at(9, 4, 0)).unwrap());
        assert!(!record(&conn, &urge("file", "x", "blocked"), at(9, 4, 0)).unwrap());

        let s = summary(&conn, "2026-11-30", "2026-11-30").unwrap();
        assert_eq!((s.blocked, s.resisted, s.opened), (2, 1, 1));
        assert_eq!(s.top[0].name, "steam.exe");
        assert_eq!(s.top[0].count, 2);
        assert_eq!(s.days, vec![("2026-11-30".to_string(), 4)]);
        assert_eq!(
            summary(&conn, "2026-11-29", "2026-11-29").unwrap(),
            UrgeSummary::default()
        );
    }

    #[test]
    fn distracting_apps_and_sites_get_the_pause() {
        let conn = crate::db::open_in_memory().unwrap();
        let t = at(9, 0, 0);
        let (game, _) =
            crate::db::get_or_create_app(&conn, "Game.exe", "", || "Game".into(), t).unwrap();
        crate::db::get_or_create_app(&conn, "code.exe", "", || "Code".into(), t).unwrap();
        let yt = crate::db::get_or_create_website(&conn, "youtube.com", t).unwrap();
        let cat = |name: &str| -> i64 {
            conn.query_row("SELECT id FROM categories WHERE name = ?1", [name], |r| {
                r.get(0)
            })
            .unwrap()
        };
        conn.execute(
            "UPDATE applications SET category_id = ?1 WHERE id = ?2",
            params![cat("Gaming"), game],
        )
        .unwrap();
        conn.execute(
            "UPDATE websites SET category_id = ?1 WHERE id = ?2",
            params![cat("Entertainment"), yt],
        )
        .unwrap();
        let (apps, sites) = targets(&conn).unwrap();
        assert_eq!(apps, vec!["game.exe".to_string()]);
        assert_eq!(sites, vec!["youtube.com".to_string()]);

        assert!(!load(&conn).unwrap().enabled, "off until turned on");
        assert!(set(
            &conn,
            PauseConfig {
                enabled: true,
                secs: 2,
                allow_mins: 15
            }
        )
        .is_err());
        set(
            &conn,
            PauseConfig {
                enabled: true,
                secs: 10,
                allow_mins: 15,
            },
        )
        .unwrap();
        assert!(load(&conn).unwrap().enabled);
    }
}
