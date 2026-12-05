//! Pairing the browser extension with FocusTrack (#16).
//!
//! The local API used to trust any browser extension and any local program.
//! Now each browser pairs once: Settings shows a 6-digit code (5 minutes,
//! 5 tries), the extension sends it to `/v1/pair` and gets a random token,
//! which it sends with every request afterwards. FocusTrack keeps only a
//! SHA-256 hash of each token, so the database can't be used to impersonate a
//! browser. A paired browser can be removed in Settings.

use chrono::{Duration, Local, NaiveDateTime};
use rand::RngCore;
use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

const KEY: &str = "extension_tokens";
const CODE_SECS: i64 = 300;
const MAX_TRIES: u32 = 5;
/// Oldest pairings are dropped beyond this many browsers.
const MAX_BROWSERS: usize = 10;

/// An open pairing (shown in Settings).
#[derive(Debug, Clone)]
pub struct Pairing {
    pub code: String,
    pub expires: NaiveDateTime,
    tries: u32,
}

/// A paired browser as stored (token hash included).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
struct Stored {
    hash: String,
    browser: String,
    paired: String,
}

/// A paired browser, for Settings.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct PairedBrowser {
    /// Short ID (start of the token's hash), to remove it.
    pub id: String,
    pub browser: String,
    pub paired: String,
}

#[derive(Debug, PartialEq)]
pub enum ClaimError {
    NoPairing,
    WrongCode,
    TooManyTries,
}

fn hash(token: &str) -> String {
    let mut h = Sha256::new();
    h.update(token.as_bytes());
    h.finalize().iter().map(|b| format!("{b:02x}")).collect()
}

fn stored(conn: &Connection) -> Vec<Stored> {
    crate::db::get_setting(conn, KEY)
        .ok()
        .flatten()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

fn save(conn: &Connection, list: &[Stored]) -> rusqlite::Result<()> {
    crate::db::set_setting(
        conn,
        KEY,
        &serde_json::to_string(list).unwrap_or_else(|_| "[]".into()),
    )
}

/// Opens a pairing: a new 6-digit code, valid for 5 minutes.
pub fn start(now: NaiveDateTime) -> Pairing {
    let code = format!("{:06}", rand::thread_rng().next_u32() % 1_000_000);
    Pairing {
        code,
        expires: now + Duration::seconds(CODE_SECS),
        tries: 0,
    }
}

/// The extension sends the code; on a match it gets a new token (shown once).
pub fn claim(
    conn: &Connection,
    open: &mut Option<Pairing>,
    code: &str,
    browser: &str,
    now: NaiveDateTime,
) -> Result<String, ClaimError> {
    let Some(p) = open.as_mut().filter(|p| now < p.expires) else {
        *open = None;
        return Err(ClaimError::NoPairing);
    };
    if p.tries >= MAX_TRIES {
        *open = None;
        return Err(ClaimError::TooManyTries);
    }
    if code.trim() != p.code {
        p.tries += 1;
        if p.tries >= MAX_TRIES {
            *open = None;
            return Err(ClaimError::TooManyTries);
        }
        return Err(ClaimError::WrongCode);
    }
    *open = None;
    let mut bytes = [0u8; 32];
    rand::thread_rng().fill_bytes(&mut bytes);
    let token: String = bytes.iter().map(|b| format!("{b:02x}")).collect();
    let mut list = stored(conn);
    list.push(Stored {
        hash: hash(&token),
        browser: browser.chars().take(20).collect(),
        paired: now.format("%Y-%m-%d %H:%M").to_string(),
    });
    let extra = list.len().saturating_sub(MAX_BROWSERS);
    list.drain(..extra);
    save(conn, &list).map_err(|_| ClaimError::NoPairing)?;
    Ok(token)
}

/// The browser a token belongs to, if it's paired.
pub fn check(conn: &Connection, token: Option<&str>) -> Option<String> {
    let token = token.map(str::trim).filter(|t| t.len() == 64)?;
    let h = hash(token);
    stored(conn)
        .into_iter()
        .find(|s| s.hash == h)
        .map(|s| s.browser)
}

pub fn list(conn: &Connection) -> Vec<PairedBrowser> {
    stored(conn)
        .into_iter()
        .map(|s| PairedBrowser {
            id: s.hash[..12].to_string(),
            browser: s.browser,
            paired: s.paired,
        })
        .collect()
}

/// Removes a paired browser; it has to pair again.
pub fn remove(conn: &Connection, id: &str) -> rusqlite::Result<()> {
    let list: Vec<Stored> = stored(conn)
        .into_iter()
        .filter(|s| !s.hash.starts_with(id) || id.len() < 8)
        .collect();
    save(conn, &list)
}

pub fn now() -> NaiveDateTime {
    Local::now().naive_local()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(m: u32) -> NaiveDateTime {
        chrono::NaiveDate::from_ymd_opt(2026, 11, 30)
            .unwrap()
            .and_hms_opt(10, m, 0)
            .unwrap()
    }

    #[test]
    fn pairing_gives_a_token_once_and_only_for_the_right_code() {
        let conn = crate::db::open_in_memory().unwrap();
        // Nothing open: no token.
        let mut open = None;
        assert_eq!(
            claim(&conn, &mut open, "123456", "chrome", at(0)),
            Err(ClaimError::NoPairing)
        );

        let mut open = Some(start(at(0)));
        let code = open.as_ref().unwrap().code.clone();
        assert_eq!(code.len(), 6);
        let wrong = if code == "000000" { "000001" } else { "000000" };
        assert_eq!(
            claim(&conn, &mut open, wrong, "chrome", at(1)),
            Err(ClaimError::WrongCode)
        );
        let token = claim(&conn, &mut open, &code, "chrome", at(1)).unwrap();
        assert_eq!(token.len(), 64);
        assert!(open.is_none(), "a code works once");
        assert_eq!(check(&conn, Some(&token)).as_deref(), Some("chrome"));
        assert_eq!(check(&conn, Some(&"0".repeat(64))), None);
        assert_eq!(check(&conn, None), None);
        // Only the hash is stored.
        let raw = crate::db::get_setting(&conn, KEY).unwrap().unwrap();
        assert!(!raw.contains(&token));

        // Removing it un-pairs that browser.
        let id = list(&conn)[0].id.clone();
        remove(&conn, &id).unwrap();
        assert_eq!(check(&conn, Some(&token)), None);
    }

    #[test]
    fn codes_expire_and_guessing_stops_after_five_tries() {
        let conn = crate::db::open_in_memory().unwrap();
        let mut open = Some(start(at(0)));
        let code = open.as_ref().unwrap().code.clone();
        assert_eq!(
            claim(&conn, &mut open, &code, "edge", at(6)),
            Err(ClaimError::NoPairing),
            "expired"
        );

        let mut open = Some(start(at(0)));
        let code = open.as_ref().unwrap().code.clone();
        let wrong = if code == "000000" { "000001" } else { "000000" };
        for _ in 0..4 {
            assert_eq!(
                claim(&conn, &mut open, wrong, "edge", at(1)),
                Err(ClaimError::WrongCode)
            );
        }
        assert_eq!(
            claim(&conn, &mut open, wrong, "edge", at(1)),
            Err(ClaimError::TooManyTries)
        );
        assert_eq!(
            claim(&conn, &mut open, &code, "edge", at(1)),
            Err(ClaimError::NoPairing),
            "closed"
        );
    }
}
