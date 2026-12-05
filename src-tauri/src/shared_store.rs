//! Small JSON values kept in the `shared_settings` table. Each key syncs to
//! every device on its own and the newest edit wins (the table's triggers in
//! `db.rs` keep its version and clock).
//!
//! Two ways to use it: one value per key (`get` / `set`), or a collection of
//! records under a key prefix such as `study.task:` (`load` / `one` / `put`).

use rusqlite::{params, Connection, OptionalExtension};
use serde::{de::DeserializeOwned, Serialize};

/// The value under `key`. None if there is none, or if it can't be read (a
/// newer app version may have changed its shape).
pub fn get<T: DeserializeOwned>(conn: &Connection, key: &str) -> rusqlite::Result<Option<T>> {
    let raw: Option<String> = conn
        .query_row(
            "SELECT value FROM shared_settings WHERE key = ?1",
            params![key],
            |r| r.get(0),
        )
        .optional()?;
    Ok(raw.and_then(|r| serde_json::from_str(&r).ok()))
}

/// Saves `value` under `key`, to be synced.
pub fn set<T: Serialize>(conn: &Connection, key: &str, value: &T) -> rusqlite::Result<()> {
    let json = serde_json::to_string(value)
        .map_err(|e| rusqlite::Error::ToSqlConversionFailure(Box::new(e)))?;
    conn.execute(
        "INSERT INTO shared_settings (key, value, uuid) VALUES (?1, ?2, ?3)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![key, json, focustrack_sync_proto::name_id("setting", key)],
    )?;
    Ok(())
}

/// Every readable record under `prefix`, in key order.
pub fn load<T: DeserializeOwned>(conn: &Connection, prefix: &str) -> rusqlite::Result<Vec<T>> {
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

/// The record `id` under `prefix`, if there is a readable one.
pub fn one<T: DeserializeOwned>(conn: &Connection, prefix: &str, id: &str) -> Option<T> {
    get(conn, &format!("{prefix}{id}")).ok().flatten()
}

/// Saves the record `id` under `prefix`.
pub fn put<T: Serialize>(conn: &Connection, prefix: &str, id: &str, v: &T) -> Result<(), String> {
    set(conn, &format!("{prefix}{id}"), v).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db;
    use serde::Deserialize;

    #[derive(Debug, PartialEq, Serialize, Deserialize)]
    struct Item {
        id: String,
        n: i64,
    }

    fn item(id: &str, n: i64) -> Item {
        Item { id: id.into(), n }
    }

    #[test]
    fn a_value_per_key() {
        let conn = db::open_in_memory().unwrap();
        assert_eq!(get::<Item>(&conn, "k").unwrap(), None);
        set(&conn, "k", &item("a", 1)).unwrap();
        set(&conn, "k", &item("a", 2)).unwrap();
        assert_eq!(get(&conn, "k").unwrap(), Some(item("a", 2)), "replaced");
    }

    #[test]
    fn records_under_a_prefix() {
        let conn = db::open_in_memory().unwrap();
        put(&conn, "t:", "b", &item("b", 2)).unwrap();
        put(&conn, "t:", "a", &item("a", 1)).unwrap();
        set(&conn, "other", &item("x", 9)).unwrap();
        assert_eq!(
            load::<Item>(&conn, "t:").unwrap(),
            vec![item("a", 1), item("b", 2)]
        );
        assert_eq!(one(&conn, "t:", "b"), Some(item("b", 2)));
        assert_eq!(one::<Item>(&conn, "t:", "c"), None);
    }

    #[test]
    fn unreadable_values_are_skipped() {
        let conn = db::open_in_memory().unwrap();
        set(&conn, "t:bad", &"not an item").unwrap();
        put(&conn, "t:", "a", &item("a", 1)).unwrap();
        assert_eq!(load::<Item>(&conn, "t:").unwrap(), vec![item("a", 1)]);
        assert_eq!(get::<Item>(&conn, "t:bad").unwrap(), None);
    }

    #[test]
    fn saved_values_are_marked_for_sync() {
        let conn = db::open_in_memory().unwrap();
        set(&conn, "k", &1).unwrap();
        let (uuid, pending): (String, bool) = conn
            .query_row(
                "SELECT uuid, version > synced_version FROM shared_settings WHERE key = 'k'",
                [],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .unwrap();
        assert_eq!(uuid, focustrack_sync_proto::name_id("setting", "k"));
        assert!(pending);
    }
}
