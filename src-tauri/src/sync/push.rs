//! Sending: this device's records waiting to be uploaded, and marking them
//! synced once the server acknowledges them.

use super::*;

/// Where a pushed record came from, to mark it synced once acknowledged.
pub(super) enum Source {
    Table(&'static str),
    Tombstone,
    Device,
    /// An app's or website's category: (table, key column, key).
    Category(&'static str, &'static str, String),
}

pub(super) struct Outgoing {
    pub(super) env: Envelope,
    pub(super) source: Source,
}

pub(super) fn s(r: &rusqlite::Row, i: usize) -> rusqlite::Result<String> {
    r.get::<_, Option<String>>(i).map(|v| v.unwrap_or_default())
}

/// This device's records waiting to be uploaded (at most `limit`).
pub(super) fn collect_pending(
    conn: &Connection,
    key: &AccountKey,
    limit: usize,
) -> rusqlite::Result<Vec<Outgoing>> {
    let me = device::id(conn)?;
    let mut out: Vec<Outgoing> = Vec::new();
    let lim = limit as i64;
    let seal = |out: &mut Vec<Outgoing>,
                id: String,
                kind: &str,
                day: String,
                version: i64,
                hlc: Option<String>,
                deleted: bool,
                body: Value,
                source: Source| {
        out.push(Outgoing {
            env: Envelope::seal(
                key,
                &id,
                kind,
                &me,
                &day,
                version.max(1),
                hlc,
                deleted,
                &body,
            ),
            source,
        });
    };

    // The device record (name and status), whenever it changed.
    let name = device::name(conn);
    let dev_version: i64 = setting(conn, "device_record_version")
        .and_then(|v| v.parse().ok())
        .unwrap_or(0);
    if setting(conn, "device_record_synced").as_deref()
        != Some(&format!("{dev_version}:{}", device_signature(conn)))
    {
        seal(
            &mut out,
            me.clone(),
            kind::DEVICE,
            today(),
            dev_version + 1,
            None,
            false,
            json!({
                "name": name,
                "platform": device::PLATFORM,
                "appVersion": env!("CARGO_PKG_VERSION"),
                "paused": setting(conn, "paused").as_deref() == Some("1"),
                "syncError": setting(conn, "sync_error"),
            }),
            Source::Device,
        );
    }

    // Remote controls for devices (#66).
    let mut stmt = conn.prepare(
        "SELECT uuid, version, hlc, target, pause_tracking, sync_enabled FROM device_controls
         WHERE version > synced_version LIMIT ?1",
    )?;
    let rows = stmt.query_map(params![lim], |r| {
        Ok((
            s(r, 0)?,
            r.get::<_, i64>(1)?,
            r.get::<_, Option<String>>(2)?,
            json!({ "target": s(r, 3)?, "pauseTracking": r.get::<_, i64>(4)? != 0,
                    "syncEnabled": r.get::<_, i64>(5)? != 0 }),
        ))
    })?;
    for row in rows {
        let (id, v, h, body) = row?;
        seal(
            &mut out,
            id,
            kind::DEVICE_CONTROL,
            today(),
            v,
            h,
            false,
            body,
            Source::Table("device_controls"),
        );
    }

    // Records kept in a table row each (see `kinds`).
    for k in ROW_KINDS {
        for p in (k.pending)(conn, lim)? {
            let day = p.day.unwrap_or_else(today);
            let source = Source::Table(k.table);
            seal(
                &mut out, p.id, k.kind, day, p.version, p.hlc, false, p.body, source,
            );
        }
    }

    // Categories the user picked for apps and websites (#62).
    let mut stmt = conn.prepare(
        "SELECT a.app_key, a.cat_version, a.cat_hlc, a.exe_name, COALESCE(a.exe_path, ''), a.display_name, c.name
         FROM applications a LEFT JOIN categories c ON c.id = a.category_id
         WHERE a.cat_version > a.cat_synced LIMIT ?1",
    )?;
    let rows = stmt.query_map(params![lim], |r| {
        Ok((
            s(r, 0)?,
            r.get::<_, i64>(1)?,
            r.get::<_, Option<String>>(2)?,
            json!({ "appKey": s(r, 0)?, "exe": s(r, 3)?, "path": s(r, 4)?, "name": s(r, 5)?,
                    "category": r.get::<_, Option<String>>(6)? }),
        ))
    })?;
    for row in rows {
        let (key, v, h, body) = row?;
        seal(
            &mut out,
            focustrack_sync_proto::name_id("app_category", &key),
            kind::APP_CATEGORY,
            today(),
            v,
            h,
            false,
            body,
            Source::Category("applications", "app_key", key),
        );
    }
    let mut stmt = conn.prepare(
        "SELECT w.domain, w.cat_version, w.cat_hlc, c.name
         FROM websites w LEFT JOIN categories c ON c.id = w.category_id
         WHERE w.cat_version > w.cat_synced LIMIT ?1",
    )?;
    let rows = stmt.query_map(params![lim], |r| {
        Ok((
            s(r, 0)?,
            r.get::<_, i64>(1)?,
            r.get::<_, Option<String>>(2)?,
            json!({ "domain": s(r, 0)?, "category": r.get::<_, Option<String>>(3)? }),
        ))
    })?;
    for row in rows {
        let (domain, v, h, body) = row?;
        seal(
            &mut out,
            focustrack_sync_proto::name_id("site_category", &domain.to_ascii_lowercase()),
            kind::SITE_CATEGORY,
            today(),
            v,
            h,
            false,
            body,
            Source::Category("websites", "domain", domain),
        );
    }

    let mut stmt = conn.prepare(
        "SELECT uuid, kind, day, hlc, version FROM sync_tombstones WHERE synced = 0 LIMIT ?1",
    )?;
    let rows = stmt.query_map(params![lim], |r| {
        Ok((s(r, 0)?, s(r, 1)?, s(r, 2)?, s(r, 3)?, r.get::<_, i64>(4)?))
    })?;
    for row in rows {
        let (id, k, day, h, v) = row?;
        let k = row_kind(&k).map_or(kind::GOAL_CHECK, |r| r.kind);
        seal(
            &mut out,
            id,
            k,
            day,
            v,
            Some(h),
            true,
            json!({}),
            Source::Tombstone,
        );
    }

    out.truncate(limit);
    Ok(out)
}

/// Marks acknowledged records as synced (only if they haven't changed since).
pub(super) fn mark_synced(
    conn: &Connection,
    sent: &[Outgoing],
    acked: &HashMap<String, i64>,
) -> rusqlite::Result<()> {
    for o in sent {
        let Some(&v) = acked.get(&o.env.id) else {
            continue;
        };
        match &o.source {
            Source::Table(t) => {
                conn.execute(
                    &format!("UPDATE {t} SET synced_version = ?2 WHERE uuid = ?1 AND version = ?2"),
                    params![o.env.id, v],
                )?;
            }
            Source::Tombstone => {
                conn.execute(
                    "UPDATE sync_tombstones SET synced = 1 WHERE uuid = ?1 AND version = ?2",
                    params![o.env.id, v],
                )?;
            }
            Source::Category(t, col, key) => {
                conn.execute(
                    &format!(
                        "UPDATE {t} SET cat_synced = ?2 WHERE {col} = ?1 AND cat_version = ?2"
                    ),
                    params![key, v],
                )?;
            }
            Source::Device => {
                db::set_setting(conn, "device_record_version", &v.to_string())?;
                db::set_setting(
                    conn,
                    "device_record_synced",
                    &format!("{v}:{}", device_signature(conn)),
                )?;
            }
        }
    }
    Ok(())
}
