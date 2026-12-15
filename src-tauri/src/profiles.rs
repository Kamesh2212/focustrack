//! Blocking profiles (improvements doc §5.1, §7, §8): reusable rules for what a
//! focus or study session blocks.
//!
//! * `block` mode: block apps and websites in the chosen categories, plus any
//!   listed explicitly.
//! * `allow_only` mode: only apps/websites in the chosen categories (or listed)
//!   may be used; everything else is blocked. Browsers stay open and are
//!   filtered per website.

use crate::categories::{browser_family, default_category_for, DOMAIN_MAP};
use crate::identity::is_protected_name;
use crate::installed::InstalledApp;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS), ts(export))]
pub struct Profile {
    pub id: Option<i64>,
    pub name: String,
    /// `block` | `allow_only`
    pub mode: String,
    /// Category names: blocked (block mode) or allowed (allow_only mode).
    pub categories: Vec<String>,
    /// Exe names: extra blocked / allowed apps.
    pub apps: Vec<String>,
    /// Domains: extra blocked / allowed websites.
    pub sites: Vec<String>,
    /// Open blocked things during Pomodoro breaks.
    pub unblock_on_breaks: bool,
    /// `allow` | `confirm` | `strict` — what ending a session early takes.
    pub end_early: String,
    #[serde(default)]
    pub builtin: bool,
}

/// Typed to end a session early when its profile says `confirm`, or to
/// loosen a schedule while it blocks.
pub const STOP_PHRASE: &str = "I want to stop";
/// How long a `strict` profile makes the user wait before ending early.
pub const STRICT_WAIT_SECS: i64 = 60;

impl Profile {
    pub fn validate(&self) -> Result<(), String> {
        if self.name.trim().is_empty() || self.name.len() > 60 {
            return Err("Give the profile a short name".into());
        }
        if !["block", "allow_only"].contains(&self.mode.as_str()) {
            return Err("Unknown profile mode".into());
        }
        if !["allow", "confirm", "strict"].contains(&self.end_early.as_str()) {
            return Err("Unknown early-end rule".into());
        }
        Ok(())
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, PartialOrd, Ord)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct AppRef {
    pub name: String,
    pub exe_name: String,
    pub category: String,
    /// Full path when known; identifies generic exes and launcher folders.
    pub path: Option<String>,
}

impl AppRef {
    pub fn target(&self) -> crate::identity::Target {
        crate::identity::Target::new(&self.name, &self.exe_name, self.path.as_deref())
    }
}

/// What a profile will do, shown before a session starts.
#[derive(Debug, Clone, Serialize, Deserialize, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS), ts(export))]
pub struct BlockPreview {
    pub mode: String,
    pub blocked_apps: Vec<AppRef>,
    pub blocked_sites: Vec<String>,
    /// Only for `allow_only`.
    pub allowed_apps: Vec<AppRef>,
    pub allowed_sites: Vec<String>,
}

impl BlockPreview {
    /// Both blocks at once, for a session started while a schedule or Focus
    /// first blocks: it adds to them, never replaces them. If either is
    /// allow-only, only what both let through stays open.
    pub fn combined(&self, other: &BlockPreview) -> BlockPreview {
        let exe = |a: &AppRef| a.exe_name.to_ascii_lowercase();
        let union = |a: &[AppRef], b: &[AppRef]| {
            let mut seen = BTreeSet::new();
            a.iter()
                .chain(b)
                .filter(|x| seen.insert(exe(x)))
                .cloned()
                .collect::<Vec<_>>()
        };
        // The domain, or a parent of it, is in `list`.
        let covered = |d: &String, list: &[String]| {
            list.iter().any(|l| d == l || d.ends_with(&format!(".{l}")))
        };
        let blocked_apps = union(&self.blocked_apps, &other.blocked_apps);
        let blocked_sites: Vec<String> = self
            .blocked_sites
            .iter()
            .chain(&other.blocked_sites)
            .cloned()
            .collect::<BTreeSet<_>>()
            .into_iter()
            .collect();
        let allow = |p: &BlockPreview| p.mode == "allow_only";
        let (allowed_apps, allowed_sites) = match (allow(self), allow(other)) {
            (false, false) => {
                return BlockPreview {
                    mode: self.mode.clone(),
                    blocked_apps,
                    blocked_sites,
                    allowed_apps: Vec::new(),
                    allowed_sites: Vec::new(),
                }
            }
            (true, true) => {
                let theirs: BTreeSet<String> = other.allowed_apps.iter().map(exe).collect();
                let apps = self
                    .allowed_apps
                    .iter()
                    .filter(|a| theirs.contains(&exe(a)))
                    .cloned()
                    .collect();
                let mut sites: BTreeSet<String> = self
                    .allowed_sites
                    .iter()
                    .filter(|d| covered(d, &other.allowed_sites))
                    .cloned()
                    .collect();
                sites.extend(
                    other
                        .allowed_sites
                        .iter()
                        .filter(|d| covered(d, &self.allowed_sites))
                        .cloned(),
                );
                (apps, sites.into_iter().collect())
            }
            _ => {
                let (open, block) = if allow(self) {
                    (self, other)
                } else {
                    (other, self)
                };
                let shut: BTreeSet<String> = block.blocked_apps.iter().map(exe).collect();
                (
                    open.allowed_apps
                        .iter()
                        .filter(|a| !shut.contains(&exe(a)))
                        .cloned()
                        .collect(),
                    open.allowed_sites
                        .iter()
                        .filter(|d| !covered(d, &block.blocked_sites))
                        .cloned()
                        .collect(),
                )
            }
        };
        BlockPreview {
            mode: "allow_only".into(),
            blocked_apps,
            blocked_sites,
            allowed_apps,
            allowed_sites,
        }
    }
}

fn json_list(s: &str) -> Vec<String> {
    serde_json::from_str(s).unwrap_or_default()
}

fn row_to_profile(r: &rusqlite::Row) -> rusqlite::Result<Profile> {
    Ok(Profile {
        id: Some(r.get(0)?),
        name: r.get(1)?,
        mode: r.get(2)?,
        categories: json_list(&r.get::<_, String>(3)?),
        apps: json_list(&r.get::<_, String>(4)?),
        sites: json_list(&r.get::<_, String>(5)?),
        unblock_on_breaks: r.get::<_, i64>(6)? != 0,
        end_early: r.get(7)?,
        builtin: r.get::<_, i64>(8)? != 0,
    })
}

const COLS: &str = "id, name, mode, categories, apps, sites, unblock_on_breaks, end_early, builtin";

pub fn list(conn: &Connection) -> rusqlite::Result<Vec<Profile>> {
    let mut stmt = conn.prepare(&format!(
        "SELECT {COLS} FROM block_profiles ORDER BY builtin DESC, id"
    ))?;
    let rows = stmt.query_map([], row_to_profile)?;
    let out = rows.collect();
    out
}

pub fn get(conn: &Connection, id: i64) -> rusqlite::Result<Option<Profile>> {
    conn.query_row(
        &format!("SELECT {COLS} FROM block_profiles WHERE id = ?1"),
        params![id],
        row_to_profile,
    )
    .optional()
}

pub fn save(conn: &Connection, p: &Profile) -> Result<i64, String> {
    p.validate()?;
    let clean = |v: &[String]| {
        let set: BTreeSet<String> = v
            .iter()
            .map(|s| s.trim().to_ascii_lowercase())
            .filter(|s| !s.is_empty())
            .collect();
        serde_json::to_string(&set.into_iter().collect::<Vec<_>>()).unwrap_or_else(|_| "[]".into())
    };
    let cats = serde_json::to_string(&p.categories).unwrap_or_else(|_| "[]".into());
    let res = match p.id {
        Some(id) => conn
            .execute(
                "UPDATE block_profiles SET name = ?1, mode = ?2, categories = ?3, apps = ?4, sites = ?5,
                 unblock_on_breaks = ?6, end_early = ?7 WHERE id = ?8",
                params![p.name.trim(), p.mode, cats, clean(&p.apps), clean(&p.sites), p.unblock_on_breaks, p.end_early, id],
            )
            .map(|_| id),
        None => conn
            .execute(
                "INSERT INTO block_profiles (name, mode, categories, apps, sites, unblock_on_breaks, end_early)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                params![p.name.trim(), p.mode, cats, clean(&p.apps), clean(&p.sites), p.unblock_on_breaks, p.end_early],
            )
            .map(|_| conn.last_insert_rowid()),
    };
    res.map_err(|e| {
        if e.to_string().contains("UNIQUE") {
            "A profile with that name already exists".to_string()
        } else {
            e.to_string()
        }
    })
}

pub fn delete(conn: &Connection, id: i64) -> rusqlite::Result<()> {
    conn.execute(
        "DELETE FROM block_profiles WHERE id = ?1 AND builtin = 0",
        params![id],
    )?;
    Ok(())
}

/// Every app we know of (used or installed) with its category.
fn candidate_apps(
    conn: &Connection,
    installed: &[InstalledApp],
) -> rusqlite::Result<BTreeMap<String, AppRef>> {
    let mut out = BTreeMap::new();
    let mut stmt = conn.prepare(
        "SELECT a.app_key, a.exe_name, a.display_name, COALESCE(c.name, 'Other'), a.exe_path
         FROM applications a LEFT JOIN categories c ON c.id = a.category_id",
    )?;
    let rows = stmt.query_map([], |r| {
        Ok((
            r.get::<_, String>(0)?,
            r.get::<_, String>(1)?,
            r.get::<_, String>(2)?,
            r.get::<_, String>(3)?,
            r.get::<_, Option<String>>(4)?,
        ))
    })?;
    for row in rows {
        let (key, exe, name, category, path) = row?;
        out.insert(
            key,
            AppRef {
                name,
                exe_name: exe,
                category,
                path: path.filter(|p| !p.is_empty()),
            },
        );
    }
    for a in installed {
        let exe = a.exe_name.to_ascii_lowercase();
        let category = match default_category_for(&exe) {
            "Other" => crate::identity::category_from_path(&a.path).unwrap_or("Other"),
            c => c,
        };
        out.entry(crate::identity::app_key(&a.exe_name, &a.path))
            .or_insert_with(|| AppRef {
                name: a.name.clone(),
                exe_name: a.exe_name.clone(),
                category: category.to_string(),
                path: Some(a.path.clone()).filter(|p| !p.is_empty()),
            });
    }
    // Browsers are filtered per website; core Windows tools are never blocked.
    out.retain(|_, a| {
        let exe = a.exe_name.to_ascii_lowercase();
        browser_family(&exe).is_none() && !is_protected_name(&exe)
    });
    Ok(out)
}

/// Domains in the given categories: built-in defaults, overridden by the user's own categorisation.
fn domains_in(conn: &Connection, categories: &[String]) -> rusqlite::Result<BTreeSet<String>> {
    let mut set: BTreeSet<String> = DOMAIN_MAP
        .iter()
        .filter(|(_, c)| categories.iter().any(|x| x == c))
        .map(|(d, _)| d.to_string())
        .collect();
    let mut stmt = conn.prepare("SELECT w.domain, COALESCE(c.name, 'Other') FROM websites w LEFT JOIN categories c ON c.id = w.category_id")?;
    let rows = stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?;
    for row in rows {
        let (domain, cat) = row?;
        if categories.contains(&cat) {
            set.insert(domain);
        } else {
            set.remove(&domain);
        }
    }
    Ok(set)
}

pub fn resolve(
    conn: &Connection,
    p: &Profile,
    installed: &[InstalledApp],
) -> rusqlite::Result<BlockPreview> {
    let apps = candidate_apps(conn, installed)?;
    let listed: BTreeSet<String> = p.apps.iter().map(|a| a.to_ascii_lowercase()).collect();
    let selected = |_key: &String, a: &AppRef| {
        p.categories.contains(&a.category) || listed.contains(&a.exe_name.to_ascii_lowercase())
    };
    let mut sites = domains_in(conn, &p.categories)?;
    sites.extend(p.sites.iter().map(|s| s.to_ascii_lowercase()));

    let (mut chosen, rest): (Vec<_>, Vec<_>) = apps.iter().partition(|(exe, a)| selected(exe, a));
    // Typed-in apps FocusTrack hasn't seen yet (not installed, or never used
    // while it ran, e.g. a portable game): still blocked (or allowed) by exe name.
    let known: BTreeSet<String> = apps
        .values()
        .map(|a| a.exe_name.to_ascii_lowercase())
        .collect();
    let unseen: Vec<(String, AppRef)> = listed
        .iter()
        .filter(|exe| {
            !known.contains(*exe)
                && exe.len() > 4
                && exe.ends_with(".exe")
                && browser_family(exe).is_none()
                && !is_protected_name(exe)
        })
        .map(|exe| {
            let a = AppRef {
                name: exe.trim_end_matches(".exe").to_string(),
                exe_name: exe.clone(),
                category: "Other".into(),
                path: None,
            };
            (exe.clone(), a)
        })
        .collect();
    chosen.extend(unseen.iter().map(|(k, a)| (k, a)));
    let refs = |v: Vec<(&String, &AppRef)>| {
        let mut out: Vec<AppRef> = v.into_iter().map(|(_, a)| a.clone()).collect();
        out.sort_by_key(|a| a.name.to_lowercase());
        out
    };
    Ok(if p.mode == "allow_only" {
        BlockPreview {
            mode: p.mode.clone(),
            blocked_apps: refs(rest),
            blocked_sites: Vec::new(),
            allowed_apps: refs(chosen),
            allowed_sites: sites.into_iter().collect(),
        }
    } else {
        BlockPreview {
            mode: p.mode.clone(),
            blocked_apps: refs(chosen),
            blocked_sites: sites.into_iter().collect(),
            allowed_apps: Vec::new(),
            allowed_sites: Vec::new(),
        }
    })
}

/// The profile and what it blocks right now (with the installed apps).
pub fn preview(conn: &Connection, profile_id: i64) -> Result<(Profile, BlockPreview), String> {
    let p = get(conn, profile_id)
        .map_err(|e| e.to_string())?
        .ok_or("Profile not found")?;
    let prev = resolve(conn, &p, &crate::installed::cached()).map_err(|e| e.to_string())?;
    Ok((p, prev))
}

/// A profile's synced ID (the same on every device), from its local ID.
pub fn uuid(conn: &Connection, id: i64) -> rusqlite::Result<Option<String>> {
    Ok(conn
        .query_row(
            "SELECT uuid FROM block_profiles WHERE id = ?1",
            params![id],
            |r| r.get::<_, Option<String>>(0),
        )
        .optional()?
        .flatten())
}

#[cfg(test)]
mod combine_tests {
    use super::*;

    fn preview(mode: &str, apps: &[&str], sites: &[&str]) -> BlockPreview {
        let apps = apps
            .iter()
            .map(|e| AppRef {
                name: e.to_string(),
                exe_name: e.to_string(),
                category: "Other".into(),
                path: None,
            })
            .collect();
        let sites = sites.iter().map(|s| s.to_string()).collect();
        let mut p = BlockPreview {
            mode: mode.into(),
            ..Default::default()
        };
        if mode == "allow_only" {
            (p.allowed_apps, p.allowed_sites) = (apps, sites);
        } else {
            (p.blocked_apps, p.blocked_sites) = (apps, sites);
        }
        p
    }

    fn exes(a: &[AppRef]) -> Vec<&str> {
        a.iter().map(|a| a.exe_name.as_str()).collect()
    }

    #[test]
    fn combining_only_ever_blocks_more() {
        let block = preview("block", &["a.exe", "b.exe"], &["reddit.com"]);
        let more = preview("block", &["B.exe", "c.exe"], &["x.com"]);
        let p = block.combined(&more);
        assert_eq!(p.mode, "block");
        assert_eq!(exes(&p.blocked_apps), ["a.exe", "b.exe", "c.exe"]);
        assert_eq!(p.blocked_sites, ["reddit.com", "x.com"]);

        let only = preview(
            "allow_only",
            &["a.exe", "code.exe"],
            &["docs.rs", "old.reddit.com", "google.com"],
        );
        for p in [only.combined(&block), block.combined(&only)] {
            assert_eq!(p.mode, "allow_only");
            assert_eq!(exes(&p.allowed_apps), ["code.exe"]);
            assert_eq!(p.allowed_sites, ["docs.rs", "google.com"]);
            assert_eq!(p.blocked_sites, ["reddit.com"]);
        }

        let other = preview(
            "allow_only",
            &["code.exe", "word.exe"],
            &["mail.google.com", "docs.rs"],
        );
        let p = only.combined(&other);
        assert_eq!(exes(&p.allowed_apps), ["code.exe"]);
        assert_eq!(p.allowed_sites, ["docs.rs", "mail.google.com"]);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db;
    use chrono::NaiveDate;

    fn installed(exe: &str, name: &str) -> InstalledApp {
        InstalledApp {
            exe_name: exe.into(),
            name: name.into(),
            path: String::new(),
        }
    }

    #[test]
    fn typed_in_apps_are_blocked_even_if_never_seen() {
        let conn = db::open_in_memory().unwrap();
        let p = Profile {
            id: None,
            name: "Mine".into(),
            mode: "block".into(),
            categories: vec![],
            apps: vec![
                "PortableGame.exe".into(),
                "chrome.exe".into(),
                "notes".into(),
            ],
            sites: vec![],
            unblock_on_breaks: false,
            end_early: "confirm".into(),
            builtin: false,
        };
        let r = resolve(&conn, &p, &[]).unwrap();
        let exes: Vec<&str> = r.blocked_apps.iter().map(|a| a.exe_name.as_str()).collect();
        // Browsers are blocked per website and "notes" isn't an exe name.
        assert_eq!(exes, ["portablegame.exe"]);
        assert!(r.blocked_apps[0].target().matches(
            "portablegame.exe",
            Some(r"d:\games\portablegame.exe"),
            None
        ));
        // Installed or used already: listed once, under its own name.
        let r = resolve(&conn, &p, &[installed("PortableGame.exe", "Portable Game")]).unwrap();
        assert_eq!(r.blocked_apps.len(), 1);
        assert_eq!(r.blocked_apps[0].name, "Portable Game");
    }

    #[test]
    fn builtin_profiles_resolve() {
        let conn = db::open_in_memory().unwrap();
        let t = NaiveDate::from_ymd_opt(2026, 11, 18)
            .unwrap()
            .and_hms_opt(9, 0, 0)
            .unwrap();
        db::get_or_create_app(&conn, "Code.exe", "", || "VS Code".into(), t).unwrap();
        db::get_or_create_app(&conn, "chrome.exe", "", || "Chrome".into(), t).unwrap();
        let inst = [
            installed("steam.exe", "Steam"),
            installed("Discord.exe", "Discord"),
            installed("explorer.exe", "Explorer"),
        ];

        let all = list(&conn).unwrap();
        let study = all.iter().find(|p| p.name == "Study Mode").unwrap();
        let prev = resolve(&conn, study, &inst).unwrap();
        let names: Vec<&str> = prev.blocked_apps.iter().map(|a| a.name.as_str()).collect();
        assert_eq!(
            names,
            vec!["Steam"],
            "games blocked; Discord (Communication), browsers and Explorer are not"
        );
        assert!(prev.blocked_sites.contains(&"youtube.com".to_string()));
        assert!(prev.blocked_sites.contains(&"instagram.com".to_string()));

        let deep = all.iter().find(|p| p.name == "Deep Focus").unwrap();
        let prev = resolve(&conn, deep, &inst).unwrap();
        assert_eq!(
            prev.allowed_apps
                .iter()
                .map(|a| a.name.as_str())
                .collect::<Vec<_>>(),
            vec!["VS Code"]
        );
        assert!(prev.blocked_apps.iter().any(|a| a.name == "Discord"));
        assert!(prev.allowed_sites.contains(&"github.com".to_string()));
        assert!(
            prev.allowed_sites.contains(&"coursera.org".to_string()),
            "Study category sites are allowed"
        );
    }

    #[test]
    fn save_and_validate() {
        let conn = db::open_in_memory().unwrap();
        let mut p = Profile {
            id: None,
            name: "Exam week".into(),
            mode: "block".into(),
            categories: vec!["Gaming".into()],
            apps: vec!["Discord.exe".into()],
            sites: vec![" Reddit.com ".into()],
            unblock_on_breaks: true,
            end_early: "strict".into(),
            builtin: false,
        };
        let id = save(&conn, &p).unwrap();
        let back = get(&conn, id).unwrap().unwrap();
        assert_eq!(back.apps, vec!["discord.exe".to_string()]);
        assert_eq!(back.sites, vec!["reddit.com".to_string()]);
        assert!(save(&conn, &p).unwrap_err().contains("already exists"));
        p.mode = "nope".into();
        assert!(save(&conn, &p).is_err());
        // Built-ins can't be deleted.
        let builtin = list(&conn)
            .unwrap()
            .into_iter()
            .find(|p| p.builtin)
            .unwrap();
        delete(&conn, builtin.id.unwrap()).unwrap();
        assert!(get(&conn, builtin.id.unwrap()).unwrap().is_some());
    }

    #[test]
    fn a_profiles_synced_id_from_its_local_one() {
        let conn = db::open_in_memory().unwrap();
        let id: i64 = conn
            .query_row("SELECT MIN(id) FROM block_profiles", [], |r| r.get(0))
            .unwrap();
        let synced = uuid(&conn, id)
            .unwrap()
            .expect("built-in profiles have one");
        assert_eq!(synced.len(), 36);
        assert_eq!(uuid(&conn, 9_999).unwrap(), None);
    }
}
