//! This device's identity as the user's other devices see it: its ID, name
//! and platform. Sync, analytics, goals and focus sessions all need it, so it
//! lives here rather than in any one of them.

use crate::db;
use rusqlite::Connection;

/// This device's platform as other devices see it.
#[cfg(target_os = "android")]
pub const PLATFORM: &str = "android";
#[cfg(target_os = "ios")]
pub const PLATFORM: &str = "ios";
#[cfg(not(any(target_os = "android", target_os = "ios")))]
pub const PLATFORM: &str = "windows";

/// Settings keys. The ID is created with the database (see `db::migrate`).
const ID_KEY: &str = "device_id";
pub const NAME_KEY: &str = "device_name";

/// This device's ID, empty before the database has made one.
pub fn id(conn: &Connection) -> rusqlite::Result<String> {
    Ok(db::get_setting(conn, ID_KEY)?.unwrap_or_default())
}

/// The name the user gave this device, if any.
fn chosen_name(conn: &Connection) -> Option<String> {
    db::get_setting(conn, NAME_KEY)
        .ok()
        .flatten()
        .filter(|v| !v.is_empty())
}

fn default_name() -> String {
    std::env::var("COMPUTERNAME")
        .map(|n| {
            let mut c = n.to_lowercase();
            if let Some(f) = c.get_mut(0..1) {
                f.make_ascii_uppercase();
            }
            c
        })
        .unwrap_or_else(|_| {
            if PLATFORM == "android" {
                "Android phone".into()
            } else {
                "This PC".into()
            }
        })
}

/// This device's name (as shown to the user's other devices). A development
/// profile without a chosen name gets the profile in brackets, so two copies
/// on one PC can be told apart.
pub fn name(conn: &Connection) -> String {
    match chosen_name(conn) {
        Some(n) => n,
        None => match crate::profile::name() {
            Some(p) => format!("{} ({p})", default_name()),
            None => default_name(),
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn chosen_name_wins_over_the_default() {
        let conn = db::open_in_memory().unwrap();
        assert!(!name(&conn).is_empty(), "a default name");
        db::set_setting(&conn, NAME_KEY, "Desk").unwrap();
        assert_eq!(name(&conn), "Desk");
        db::set_setting(&conn, NAME_KEY, "").unwrap();
        assert_ne!(name(&conn), "", "an empty name falls back to the default");
    }

    #[test]
    fn id_is_made_with_the_database() {
        let conn = db::open_in_memory().unwrap();
        assert!(!id(&conn).unwrap().is_empty());
    }
}
