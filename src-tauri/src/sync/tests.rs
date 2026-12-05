use super::*;
use crate::analytics as an;

/// The real sync server on a random port, with an in-memory database.
fn server() -> String {
    let (tx, rx) = std::sync::mpsc::channel();
    thread::spawn(move || {
        let rt = tokio::runtime::Runtime::new().unwrap();
        rt.block_on(async move {
            let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
            tx.send(listener.local_addr().unwrap()).unwrap();
            let conn = focustrack_server::store::open(":memory:").unwrap();
            let app = focustrack_server::app(conn, focustrack_server::Config::default());
            focustrack_server::serve(listener, app, std::future::pending())
                .await
                .unwrap();
        });
    });
    format!("http://{}", rx.recv().unwrap())
}

struct TempDir(PathBuf);
impl Drop for TempDir {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

/// One simulated device: its own database and secrets folder.
struct Device {
    conn: Connection,
    handle: Arc<SyncHandle>,
    _dir: TempDir,
}

fn device() -> Device {
    let dir = std::env::temp_dir().join(format!("ft-sync-{}", focustrack_sync_proto::new_id()));
    std::fs::create_dir_all(&dir).unwrap();
    Device {
        conn: db::open_in_memory().unwrap(),
        handle: SyncHandle::new(dir.clone()),
        _dir: TempDir(dir),
    }
}

fn at((h, m): (u32, u32)) -> NaiveDateTime {
    Local::now().date_naive().and_hms_opt(h, m, 0).unwrap()
}

/// Today's (hour, minute) `mins` minutes ago (00:00 just after midnight),
/// for tests that need usage before "now".
fn earlier(mins: i64) -> (u32, u32) {
    use chrono::Timelike;
    let now = Local::now().naive_local();
    let t = now - chrono::Duration::minutes(mins);
    if t.date() < now.date() {
        (0, 0)
    } else {
        (t.hour(), t.minute())
    }
}

impl Device {
    fn sync(&mut self) {
        sync_once(&self.handle, &mut self.conn).unwrap();
    }
    fn id(&self) -> String {
        device::id(&self.conn).unwrap()
    }
    fn use_app(&self, exe: &str, from: (u32, u32), to: (u32, u32)) -> i64 {
        let (app, _) = db::get_or_create_app(&self.conn, exe, "", || exe.into(), at(from)).unwrap();
        let id = db::insert_usage(&self.conn, app, at(from)).unwrap();
        db::update_span(&self.conn, db::SpanKind::Usage, id, at(from), at(to)).unwrap();
        id
    }
    fn count(&self, sql: &str) -> i64 {
        self.conn.query_row(sql, [], |r| r.get(0)).unwrap()
    }
}

fn pair() -> (Device, Device) {
    let url = server();
    let a = device();
    sign_up(
        &a.handle,
        &a.conn,
        &url,
        "sam@example.com",
        "a long password",
        "Laptop",
        KdfParams::insecure_for_tests(),
    )
    .unwrap();
    let b = device();
    sign_in(
        &b.handle,
        &b.conn,
        &url,
        "sam@example.com",
        "a long password",
        "Desktop",
    )
    .unwrap();
    (a, b)
}

#[test]
fn usage_from_one_device_shows_up_combined_on_the_other() {
    let (mut a, mut b) = pair();
    a.use_app("code.exe", (9, 0), (10, 0)); // 1 h on the laptop
    b.use_app("steam.exe", (9, 0), (9, 30)); // 30 min on the desktop
    let site = db::get_or_create_website(&a.conn, "github.com", at((9, 0))).unwrap();
    let w = db::insert_website_session(&a.conn, site, "chrome", at((9, 0))).unwrap();
    db::update_span(&a.conn, db::SpanKind::Website, w, at((9, 0)), at((9, 20))).unwrap();

    a.sync();
    b.sync();
    a.sync();

    let today = an::fmt_day(Local::now().date_naive());
    for (name, d) in [("laptop", &a), ("desktop", &b)] {
        let (active, _) = an::totals(&d.conn, &today, &today).unwrap();
        assert_eq!(active, 90 * 60, "{name} shows combined screen time");
    }
    // Other devices' rows keep their device tag and aren't uploaded again.
    let from_a = b.count(&format!(
        "SELECT COUNT(*) FROM usage_sessions WHERE device_id = '{}'",
        a.id()
    ));
    assert_eq!(from_a, 1);
    assert_eq!(pending_count(&a.conn).unwrap(), 0);
    assert_eq!(pending_count(&b.conn).unwrap(), 0);
    assert_eq!(b.count("SELECT COUNT(*) FROM website_sessions"), 1);
    // Device names arrive with the device records.
    let name: String = b
        .conn
        .query_row(
            "SELECT name FROM devices WHERE id = ?1",
            params![a.id()],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(name, "Laptop");
}

#[test]
fn a_growing_session_updates_in_place_without_duplicates() {
    let (mut a, mut b) = pair();
    let id = a.use_app("code.exe", (9, 0), (9, 10));
    a.sync();
    b.sync();
    db::update_span(&a.conn, db::SpanKind::Usage, id, at((9, 0)), at((9, 45))).unwrap();
    a.sync();
    b.sync();
    assert_eq!(b.count("SELECT COUNT(*) FROM usage_sessions"), 1);
    assert_eq!(b.count("SELECT duration_secs FROM usage_sessions"), 45 * 60);
}

#[test]
fn limits_stay_per_device_but_their_settings_sync() {
    let (mut a, mut b) = pair();
    // A sets a 1-hour Steam limit; A plays Steam for 20 min, B for 50.
    let (steam, _) =
        db::get_or_create_app(&a.conn, "steam.exe", "", || "Steam".into(), at((8, 0))).unwrap();
    a.conn
        .execute(
            "INSERT INTO usage_limits (target_type, target_id, daily_limit_secs, action) VALUES ('app', ?1, 3600, 'block')",
            params![steam],
        )
        .unwrap();
    a.use_app("steam.exe", (9, 0), (9, 20));
    b.use_app("steam.exe", (10, 0), (10, 50));
    a.sync();
    b.sync();
    a.sync();

    // The limit arrived on B; each device counts only its own usage (shared budgets are #70).
    let lb = crate::limits::current_status(&b.conn, at((11, 0))).unwrap();
    assert_eq!((lb.len(), lb[0].used_secs), (1, 50 * 60));
    let la = crate::limits::current_status(&a.conn, at((11, 0))).unwrap();
    assert_eq!(la[0].used_secs, 20 * 60);

    // B edits it; A gets the edit. Then A deletes it; B loses it.
    thread::sleep(Duration::from_millis(5));
    b.conn
        .execute("UPDATE usage_limits SET daily_limit_secs = 1800", [])
        .unwrap();
    b.sync();
    a.sync();
    assert_eq!(a.count("SELECT daily_limit_secs FROM usage_limits"), 1800);
    thread::sleep(Duration::from_millis(5));
    a.conn.execute("DELETE FROM usage_limits", []).unwrap();
    a.sync();
    b.sync();
    assert_eq!(b.count("SELECT COUNT(*) FROM usage_limits"), 0);
}

#[test]
fn goals_and_their_ticks_sync_both_ways() {
    let (mut a, mut b) = pair();
    a.conn
        .execute(
            "INSERT INTO goals (kind, title) VALUES ('custom', 'Read 20 pages')",
            [],
        )
        .unwrap();
    a.sync();
    b.sync();
    let today = an::fmt_day(Local::now().date_naive());
    let goal_b = b.count("SELECT id FROM goals WHERE title = 'Read 20 pages'");
    assert!(
        crate::goals::toggle_check(&b.conn, goal_b, &today).unwrap(),
        "ticked on B"
    );
    b.sync();
    a.sync();
    assert_eq!(
        a.count("SELECT COUNT(*) FROM goal_checks"),
        1,
        "tick reached A"
    );
    let goal_a = a.count("SELECT id FROM goals");
    thread::sleep(Duration::from_millis(5));
    assert!(
        !crate::goals::toggle_check(&a.conn, goal_a, &today).unwrap(),
        "unticked on A"
    );
    a.sync();
    b.sync();
    assert_eq!(
        b.count("SELECT COUNT(*) FROM goal_checks"),
        0,
        "untick reached B"
    );
}

#[test]
fn offline_changes_wait_and_upload_later() {
    let (mut a, mut b) = pair();
    let server = setting(&a.conn, "sync_server").unwrap();
    db::set_setting(&a.conn, "sync_server", "http://127.0.0.1:9").unwrap(); // nothing listens there
    a.use_app("code.exe", (9, 0), (9, 30));
    let err = sync_once(&a.handle, &mut a.conn).err().unwrap();
    assert!(
        matches!(&err, SyncError::Client(e) if e.is_transient()),
        "{err}"
    );
    assert!(
        pending_count(&a.conn).unwrap() > 0,
        "nothing marked synced while offline"
    );

    db::set_setting(&a.conn, "sync_server", &server).unwrap();
    a.sync();
    b.sync();
    assert_eq!(b.count("SELECT COUNT(*) FROM usage_sessions"), 1);
}

#[test]
fn a_removed_device_is_told_and_signing_out_keeps_own_history() {
    let (mut a, mut b) = pair();
    a.use_app("code.exe", (9, 0), (9, 30));
    b.use_app("steam.exe", (9, 0), (9, 10));
    a.sync();
    b.sync();
    a.sync(); // A learns B's name
    assert_eq!(b.count("SELECT COUNT(*) FROM usage_sessions"), 2);

    let rows = devices(&a.handle, &a.conn).unwrap();
    assert_eq!(rows.len(), 2);
    assert!(
        rows.iter().any(|d| d.name == "Desktop" && !d.current),
        "{rows:?}"
    );
    remove_device(&a.handle, &a.conn, &b.id()).unwrap();
    assert!(matches!(
        sync_once(&b.handle, &mut b.conn),
        Err(SyncError::Revoked)
    ));

    sign_out(&b.handle, &b.conn).unwrap();
    assert_eq!(
        b.count("SELECT COUNT(*) FROM usage_sessions"),
        1,
        "only B's own usage is left"
    );
    assert!(
        vault::load(&b.handle.data_dir).is_none(),
        "secrets are gone"
    );
}

/// Signs a development profile in, for running two app copies as two
/// devices on one PC (design §11). Uses the same code as Settings.
/// FT_PROFILE_DIR, FT_SERVER, FT_EMAIL, FT_PASSWORD, FT_DEVICE_NAME, FT_SIGNUP=1 to create the account.
#[test]
#[ignore]
fn provision_profile() {
    let env = |k: &str| std::env::var(k).unwrap();
    let dir = PathBuf::from(env("FT_PROFILE_DIR"));
    std::fs::create_dir_all(&dir).unwrap();
    let conn = db::open(&dir.join("focustrack.db")).unwrap();
    let handle = SyncHandle::new(dir);
    if std::env::var("FT_SIGNUP").as_deref() == Ok("1") {
        let rk = sign_up(
            &handle,
            &conn,
            &env("FT_SERVER"),
            &env("FT_EMAIL"),
            &env("FT_PASSWORD"),
            &env("FT_DEVICE_NAME"),
            KdfParams::standard(),
        )
        .unwrap();
        println!("signed up; recovery key {}…", &rk[..8]);
    } else {
        sign_in(
            &handle,
            &conn,
            &env("FT_SERVER"),
            &env("FT_EMAIL"),
            &env("FT_PASSWORD"),
            &env("FT_DEVICE_NAME"),
        )
        .unwrap();
        println!("signed in");
    }
    println!("device {}", device::id(&conn).unwrap());
}

#[test]
fn plain_http_only_for_this_computer_and_the_home_network() {
    for ok in [
        "https://sync.example.com",
        "http://127.0.0.1:8787",
        "http://localhost:8787/",
        "http://192.168.1.20:8787",
        "http://10.0.0.5:8787",
        "http://172.20.1.2",
    ] {
        assert!(check_server(ok).is_ok(), "{ok}");
    }
    for bad in [
        "http://sync.example.com",
        "http://8.8.8.8:8787",
        "http://172.32.0.1",
        "http://192.168.1.20.evil.com",
        "ftp://192.168.1.2",
    ] {
        assert!(check_server(bad).is_err(), "{bad}");
    }
}

fn usage_count(d: &Device) -> i64 {
    d.count("SELECT COUNT(*) FROM usage_sessions")
}

#[test]
fn deleting_all_history_reaches_every_device() {
    let (mut a, mut b) = pair();
    // Before "now": deleting everything removes what started before now.
    a.use_app("code.exe", earlier(40), earlier(10));
    b.use_app("steam.exe", earlier(40), earlier(30));
    a.sync();
    b.sync();
    a.sync();
    assert_eq!((usage_count(&a), usage_count(&b)), (2, 2));

    let removed = delete_history(&a.handle, &a.conn, None, None).unwrap();
    assert_eq!(removed, 2, "both devices' records left the server");
    assert_eq!(usage_count(&a), 0);
    b.sync();
    assert_eq!(usage_count(&b), 0, "B applied the purge");
    // A new device gets nothing back.
    let c = device();
    let url = setting(&a.conn, "sync_server").unwrap();
    sign_in(
        &c.handle,
        &c.conn,
        &url,
        "sam@example.com",
        "a long password",
        "New",
    )
    .unwrap();
    let mut c = c;
    c.sync();
    assert_eq!(usage_count(&c), 0);
    // Tracking carries on afterwards.
    b.use_app("steam.exe", (11, 0), (11, 5));
    b.sync();
    a.sync();
    assert_eq!(usage_count(&a), 1);
}

#[test]
fn deleting_one_devices_history_or_older_history() {
    let (mut a, mut b) = pair();
    // Before "now": deleting everything removes what started before now.
    a.use_app("code.exe", earlier(40), earlier(10));
    b.use_app("steam.exe", earlier(40), earlier(30));
    a.sync();
    b.sync();
    a.sync();
    // Only B's history.
    delete_history(&a.handle, &a.conn, None, Some(&b.id())).unwrap();
    assert_eq!(
        a.count(&format!(
            "SELECT COUNT(*) FROM usage_sessions WHERE device_id = '{}'",
            b.id()
        )),
        0
    );
    assert_eq!(usage_count(&a), 1, "A's own history stays");
    b.sync();
    assert_eq!(usage_count(&b), 1, "B keeps only A's session");

    // History before today: nothing recorded today is touched.
    let today = Local::now().date_naive().format(db::DAY_FMT).to_string();
    assert_eq!(
        delete_history(&a.handle, &a.conn, Some(&today), None).unwrap(),
        0
    );
    assert_eq!(usage_count(&a), 1);
}

#[test]
fn deleting_the_account_needs_the_password_and_signs_everyone_out() {
    let (mut a, mut b) = pair();
    a.use_app("code.exe", (9, 0), (9, 30));
    a.sync();
    assert_eq!(
        delete_account(&a.handle, &a.conn, "wrong").err().unwrap(),
        "Wrong password"
    );
    delete_account(&a.handle, &a.conn, "a long password").unwrap();
    assert!(!a.handle.signed_in());
    assert_eq!(usage_count(&a), 1, "local history stays");
    assert!(matches!(
        sync_once(&b.handle, &mut b.conn),
        Err(SyncError::Revoked)
    ));
}

#[test]
fn export_writes_everything_decrypted() {
    let (mut a, mut b) = pair();
    a.use_app("code.exe", (9, 0), (9, 30));
    b.use_app("steam.exe", (9, 0), (9, 10));
    a.sync();
    b.sync();
    let path = a.handle.data_dir.join("export.json");
    let n = export(&a.handle, &a.conn, &path).unwrap();
    let doc: Value = serde_json::from_str(&std::fs::read_to_string(&path).unwrap()).unwrap();
    let usage: Vec<&Value> = doc["records"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|r| r["kind"] == "usage")
        .collect();
    assert_eq!(usage.len(), 2, "this device's own records too");
    assert!(usage.iter().any(|r| r["data"]["exe"] == "code.exe"));
    assert!(n >= 4, "usage plus the two device records");
}

#[test]
fn retention_round_trips() {
    let (a, _b) = pair();
    assert_eq!(retention(&a.handle, &a.conn).unwrap(), None);
    assert_eq!(
        set_retention(&a.handle, &a.conn, Some(365)).unwrap(),
        Some(365)
    );
    assert_eq!(retention(&a.handle, &a.conn).unwrap(), Some(365));
    assert!(set_retention(&a.handle, &a.conn, Some(3)).is_err());
}

#[test]
fn devices_report_status_and_can_be_controlled_remotely() {
    let (mut a, mut b) = pair();
    a.use_app("code.exe", (9, 0), (9, 30));
    a.sync();
    b.sync();
    let rows = devices(&b.handle, &b.conn).unwrap();
    let laptop = rows.iter().find(|d| d.name == "Laptop").unwrap();
    assert!(laptop.online && !laptop.paused && !laptop.sync_disabled);
    assert!(
        laptop
            .last_activity
            .as_deref()
            .is_some_and(|t| t.ends_with("09:30:00")),
        "{laptop:?}"
    );

    // B pauses tracking on A; A applies it at its next sync and reports it back.
    set_device_control(&b.handle, &b.conn, &a.id(), Some(true), None).unwrap();
    b.sync();
    a.sync();
    assert_eq!(
        setting(&a.conn, "paused").as_deref(),
        Some("1"),
        "A is paused now"
    );
    a.sync(); // publishes its new status
    b.sync();
    let rows = devices(&b.handle, &b.conn).unwrap();
    assert!(
        rows.iter().find(|d| d.name == "Laptop").unwrap().paused,
        "B sees A as paused"
    );

    // ...and resumes it.
    set_device_control(&b.handle, &b.conn, &a.id(), Some(false), None).unwrap();
    b.sync();
    a.sync();
    assert_eq!(setting(&a.conn, "paused").as_deref(), Some("0"));

    // B turns sync off on A: A stops syncing (only A can turn it back on).
    set_device_control(&b.handle, &b.conn, &a.id(), None, Some(false)).unwrap();
    b.sync();
    a.sync();
    assert_eq!(setting(&a.conn, "sync_enabled").as_deref(), Some("0"));
    assert!(devices(&b.handle, &b.conn)
        .unwrap()
        .iter()
        .any(|d| d.name == "Laptop" && d.sync_disabled));
}

#[test]
fn a_limit_for_all_devices_counts_every_devices_usage() {
    let (mut a, mut b) = pair();
    // A: 1-hour youtube.com limit across devices; 35 min on YouTube in the browser.
    let yt = db::get_or_create_website(&a.conn, "youtube.com", at((8, 0))).unwrap();
    a.conn
        .execute(
            "INSERT INTO usage_limits (target_type, target_id, daily_limit_secs, action, reach)
             VALUES ('website', ?1, 3600, 'block', 'all')",
            params![yt],
        )
        .unwrap();
    let w = db::insert_website_session(&a.conn, yt, "chrome", at((9, 0))).unwrap();
    db::update_span(&a.conn, db::SpanKind::Website, w, at((9, 0)), at((9, 35))).unwrap();
    // B (a phone): 25 min in the YouTube app.
    b.use_app("com.google.android.youtube", (10, 0), (10, 25));
    a.sync();
    b.sync();
    a.sync();

    for (name, d) in [("A", &a), ("B", &b)] {
        let l = &crate::limits::current_status(&d.conn, at((11, 0))).unwrap()[0];
        assert_eq!(l.reach, "all", "{name}: the setting synced");
        assert_eq!(l.used_secs, 60 * 60, "{name}: 35 + 25 minutes");
        assert!(l.exceeded(), "{name}");
    }
    let la = &crate::limits::current_status(&a.conn, at((11, 0))).unwrap()[0];
    assert_eq!(
        la.others_secs,
        25 * 60,
        "A sees how much came from other devices"
    );

    // Back to this device only: B's usage no longer counts on A.
    thread::sleep(Duration::from_millis(5));
    a.conn
        .execute("UPDATE usage_limits SET reach = 'device'", [])
        .unwrap();
    let la = &crate::limits::current_status(&a.conn, at((11, 0))).unwrap()[0];
    assert_eq!((la.used_secs, la.others_secs), (35 * 60, 0));
}

#[test]
fn an_app_group_syncs_with_its_limit() {
    let (mut a, mut b) = pair();
    let insta = db::get_or_create_website(&a.conn, "instagram.com", at((8, 0))).unwrap();
    a.conn
        .execute(
            r#"INSERT INTO usage_limits (target_type, target_id, daily_limit_secs, action, reach, label, members)
               VALUES ('website', ?1, 1800, 'block', 'all', 'Social media',
                       '[{"kind":"app","key":"com.instagram.android"},{"kind":"website","key":"tiktok.com"}]')"#,
            params![insta],
        )
        .unwrap();
    // B (a phone): 20 min in the Instagram app, which is in the group.
    b.use_app("com.instagram.android", (10, 0), (10, 20));
    a.sync();
    b.sync();
    a.sync();
    for (name, d) in [("A", &a), ("B", &b)] {
        let l = &crate::limits::current_status(&d.conn, at((11, 0))).unwrap()[0];
        assert_eq!(l.display_name(), "Social media", "{name}");
        assert_eq!(l.members.len(), 2, "{name}: the group synced");
        assert_eq!(
            l.used_secs,
            20 * 60,
            "{name}: the phone's Instagram app counts"
        );
    }
    // On the phone, the group's app and sites are on the block plan.
    let plan = crate::phone::block_plan(&b.conn, at((11, 0))).unwrap();
    assert!(plan.limits[0]
        .packages
        .contains(&"com.instagram.android".to_string()));
    assert_eq!(plan.limits[0].name, "Social media");

    // #31: a weekly budget with its own weekday plan syncs too.
    a.conn
        .execute(
            "UPDATE usage_limits SET period = 'week', daily_limit_secs = 36000,
                 day_secs = '[null,null,null,null,null,0,0]'",
            [],
        )
        .unwrap();
    a.sync();
    b.sync();
    let l = &crate::limits::current_status(&b.conn, at((11, 0))).unwrap()[0];
    assert_eq!(l.period, "week");
    assert_eq!(l.base_limit_secs, 36000);
    assert_eq!(l.day_secs[5], Some(0));
    assert_eq!(l.members.len(), 2, "the group stays");
}

#[test]
fn study_subjects_tasks_and_manual_time_sync() {
    use crate::study::{self, Entry, Subject, Task};
    let (mut a, mut b) = pair();
    let s = study::save_subject(
        &a.conn,
        Subject {
            name: "Maths".into(),
            ..Default::default()
        },
    )
    .unwrap();
    let t = study::save_task(
        &a.conn,
        Task {
            title: "Limits".into(),
            subject_id: Some(s.id.clone()),
            ..Default::default()
        },
    )
    .unwrap();
    let e = study::save_entry(
        &a.conn,
        Entry {
            start: db::fmt_time(at((8, 0))),
            end: db::fmt_time(at((9, 0))),
            subject_id: Some(s.id.clone()),
            task_id: Some(t.id.clone()),
            ..Default::default()
        },
        at((12, 0)),
    )
    .unwrap();
    a.sync();
    b.sync();
    let o = study::overview(&b.conn, at((12, 0)).date()).unwrap();
    assert_eq!(o.subjects[0].total_secs, 3600);
    assert_eq!(o.tasks[0].total_secs, 3600);
    // B renames the subject and deletes the entry; A follows.
    let mut renamed = o.subjects[0].subject.clone();
    renamed.name = "Mathematics".into();
    study::save_subject(&b.conn, renamed).unwrap();
    study::delete_entry(&b.conn, &e.id).unwrap();
    b.sync();
    a.sync();
    let o = study::overview(&a.conn, at((12, 0)).date()).unwrap();
    assert_eq!(o.subjects.len(), 1);
    assert_eq!(o.subjects[0].subject.name, "Mathematics");
    assert_eq!(o.subjects[0].total_secs, 0);
    assert!(o.entries.is_empty());
}

fn profile(name: &str, sites: &[&str]) -> crate::profiles::Profile {
    crate::profiles::Profile {
        id: None,
        name: name.into(),
        mode: "block".into(),
        categories: vec!["Gaming".into()],
        apps: vec![],
        sites: sites.iter().map(|s| s.to_string()).collect(),
        unblock_on_breaks: false,
        end_early: "confirm".into(),
        builtin: false,
    }
}

fn profile_sites(d: &Device, name: &str) -> String {
    d.conn
        .query_row(
            "SELECT sites FROM block_profiles WHERE name = ?1",
            params![name],
            |r| r.get(0),
        )
        .unwrap()
}

fn category_of(d: &Device, sql: &str) -> Option<String> {
    d.conn.query_row(sql, [], |r| r.get(0)).unwrap()
}

#[test]
fn profiles_and_categories_sync_both_ways() {
    let (mut a, mut b) = pair();
    // Untouched built-in profiles aren't pushed, and never duplicate.
    assert_eq!(
        a.count("SELECT COUNT(*) FROM block_profiles WHERE version > synced_version"),
        0
    );

    // A: a new profile, an app and a website put in other categories.
    crate::profiles::save(&a.conn, &profile("Exams", &["reddit.com"])).unwrap();
    a.use_app("Discord.exe", (9, 0), (9, 10));
    a.conn
        .execute(
            "UPDATE applications SET category_id = (SELECT id FROM categories WHERE name = 'Gaming')
             WHERE exe_name = 'Discord.exe'",
            [],
        )
        .unwrap();
    let w = db::get_or_create_website(&a.conn, "news.ycombinator.com", at((9, 0))).unwrap();
    a.conn
        .execute(
            "UPDATE websites SET category_id = (SELECT id FROM categories WHERE name = 'Entertainment') WHERE id = ?1",
            params![w],
        )
        .unwrap();
    a.sync();
    b.sync();
    assert_eq!(profile_sites(&b, "Exams"), r#"["reddit.com"]"#);
    assert_eq!(
        b.count("SELECT COUNT(*) FROM block_profiles"),
        5,
        "4 built-in + Exams"
    );
    let app_cat = "SELECT c.name FROM applications a JOIN categories c ON c.id = a.category_id
                   WHERE a.exe_name = 'Discord.exe'";
    let site_cat = "SELECT c.name FROM websites w JOIN categories c ON c.id = w.category_id
                    WHERE w.domain = 'news.ycombinator.com'";
    assert_eq!(category_of(&b, app_cat).as_deref(), Some("Gaming"));
    assert_eq!(category_of(&b, site_cat).as_deref(), Some("Entertainment"));
    // Applying didn't make B push the same changes back.
    assert_eq!(
        b.count("SELECT COUNT(*) FROM applications WHERE cat_version > cat_synced"),
        0
    );
    assert_eq!(
        b.count("SELECT COUNT(*) FROM block_profiles WHERE version > synced_version"),
        0
    );

    // B: edits a built-in profile and moves the app again; A gets both.
    thread::sleep(Duration::from_millis(5));
    b.conn
        .execute(
            "UPDATE block_profiles SET sites = '[\"x.com\"]' WHERE name = 'Study Mode'",
            [],
        )
        .unwrap();
    b.conn
        .execute(
            "UPDATE applications SET category_id = (SELECT id FROM categories WHERE name = 'Communication')
             WHERE exe_name = 'Discord.exe'",
            [],
        )
        .unwrap();
    b.sync();
    a.sync();
    assert_eq!(profile_sites(&a, "Study Mode"), r#"["x.com"]"#);
    assert_eq!(category_of(&a, app_cat).as_deref(), Some("Communication"));

    // Deleting a profile on A deletes it on B.
    let id: i64 = a
        .conn
        .query_row(
            "SELECT id FROM block_profiles WHERE name = 'Exams'",
            [],
            |r| r.get(0),
        )
        .unwrap();
    crate::profiles::delete(&a.conn, id).unwrap();
    a.sync();
    b.sync();
    assert_eq!(
        b.count("SELECT COUNT(*) FROM block_profiles WHERE name = 'Exams'"),
        0
    );
}

#[test]
fn offline_edits_to_profiles_resolve_without_losing_either() {
    let (mut a, mut b) = pair();
    // Both edit the same profile while offline: the later edit wins on both.
    a.conn
        .execute(
            "UPDATE block_profiles SET sites = '[\"a.com\"]' WHERE name = 'Work Mode'",
            [],
        )
        .unwrap();
    thread::sleep(Duration::from_millis(5));
    b.conn
        .execute(
            "UPDATE block_profiles SET sites = '[\"b.com\"]' WHERE name = 'Work Mode'",
            [],
        )
        .unwrap();
    // Both make a profile with the same name: both are kept.
    crate::profiles::save(&a.conn, &profile("Exams", &["a.com"])).unwrap();
    crate::profiles::save(&b.conn, &profile("Exams", &["b.com"])).unwrap();
    a.sync();
    b.sync();
    a.sync();
    for (n, d) in [("A", &a), ("B", &b)] {
        assert_eq!(profile_sites(d, "Work Mode"), r#"["b.com"]"#, "{n}");
        assert_eq!(
            d.count("SELECT COUNT(*) FROM block_profiles WHERE name LIKE 'Exams%'"),
            2,
            "{n}"
        );
    }
    assert_eq!(profile_sites(&a, "Exams (2)"), r#"["b.com"]"#);
    assert_eq!(profile_sites(&b, "Exams (2)"), r#"["a.com"]"#);
}

fn focus_plan() -> crate::focus::FocusPlan {
    crate::focus::FocusPlan {
        label: "Revision".into(),
        focus_mins: 50,
        break_mins: 10,
        long_break_mins: 0,
        rounds: 2,
        profile_id: None,
        mode: "focus".into(),
        subject: None,
        goal_text: None,
        goal_id: None,
        task: None,
        task_title: None,
    }
}

#[test]
fn a_focus_session_runs_on_both_devices_and_ends_on_both() {
    use crate::focus;
    let (mut a, mut b) = pair();
    let (sa, sb) = (
        crate::state::Shared::new(false, 300),
        crate::state::Shared::new(false, 300),
    );
    let study: i64 = a
        .conn
        .query_row(
            "SELECT id FROM block_profiles WHERE name = 'Study Mode'",
            [],
            |r| r.get(0),
        )
        .unwrap();
    let st = focus::start(
        &a.conn,
        &sa,
        focus::FocusPlan {
            profile_id: Some(study),
            ..focus_plan()
        },
        vec!["*".into()],
    )
    .unwrap();
    assert!(st.run.as_ref().is_some_and(|r| !r.joined));
    assert!(focus_run_active(&a.conn));
    a.sync();
    b.sync();

    // B joins: same session, same profile, blocking on; no second history row.
    let (title, _) = focus::follow_runs(&b.conn, &sb, now())
        .unwrap()
        .expect("joined");
    assert!(title.contains("Laptop"), "{title}");
    let fb = focus::status(&sb).unwrap();
    assert_eq!((fb.label.as_str(), fb.round, fb.rounds), ("Revision", 1, 2));
    assert_eq!(fb.profile_name.as_deref(), Some("Study Mode"));
    assert!(fb.blocking);
    assert!(fb.run.as_ref().is_some_and(|r| r.joined));
    assert_eq!(fb.plan_ends_at, st.plan_ends_at);
    assert_eq!(
        b.count(&format!(
            "SELECT COUNT(*) FROM focus_sessions WHERE device_id = {}",
            db::OWN_DEVICE
        )),
        0
    );
    assert!(
        focus::follow_runs(&b.conn, &sb, now()).unwrap().is_none(),
        "joins once"
    );

    // B ends it early (Study Mode asks for the phrase); A's session ends too.
    assert!(
        focus::stop(&b.conn, &sb, None).is_err(),
        "the profile's rules apply"
    );
    focus::stop(&b.conn, &sb, Some(crate::profiles::STOP_PHRASE)).unwrap();
    assert!(
        focus::follow_runs(&b.conn, &sb, now()).unwrap().is_none(),
        "no rejoining"
    );
    b.sync();
    a.sync();
    let (_, body) = focus::follow_runs(&a.conn, &sa, now())
        .unwrap()
        .expect("ended");
    assert!(body.contains("ended on another device"), "{body}");
    assert!(focus::status(&sa).is_none());
    assert_eq!(
        a.count("SELECT COUNT(*) FROM focus_sessions WHERE end_time IS NOT NULL AND completed = 0"),
        1,
        "recorded once, as ended early"
    );
    assert!(!focus_run_active(&a.conn));
}

#[test]
fn a_focus_session_for_other_devices_leaves_this_one_alone() {
    use crate::focus;
    let (mut a, mut b) = pair();
    let sb = crate::state::Shared::new(false, 300);
    let sa = crate::state::Shared::new(false, 300);
    focus::start(&a.conn, &sa, focus_plan(), vec!["some-other-device".into()]).unwrap();
    a.sync();
    b.sync();
    assert!(focus::follow_runs(&b.conn, &sb, now()).unwrap().is_none());
    // B is busy with its own session: a run for it waits.
    focus::stop(&a.conn, &sa, None).unwrap();
    focus::start(&b.conn, &sb, focus_plan(), vec![]).unwrap();
    focus::start(&a.conn, &sa, focus_plan(), vec![b.id()]).unwrap();
    a.sync();
    b.sync();
    assert!(focus::follow_runs(&b.conn, &sb, now()).unwrap().is_none());
    assert!(focus::status(&sb).unwrap().run.is_none());
}

#[test]
fn goals_combine_devices_and_notify_once() {
    let (mut a, mut b) = pair();
    // "Study at least 1 hour", made on the laptop.
    a.conn
        .execute(
            "INSERT INTO goals (kind, category_id, target, enabled)
             VALUES ('min_category', (SELECT id FROM categories WHERE name = 'Study'), 3600, 1)",
            [],
        )
        .unwrap();
    // 40 minutes of Anki on the laptop, 30 on the phone.
    let study =
        "UPDATE applications SET category_id = (SELECT id FROM categories WHERE name = 'Study')";
    a.use_app("anki.exe", (9, 0), (9, 40));
    a.conn.execute(study, []).unwrap();
    b.use_app("com.ichi2.anki", (10, 0), (10, 30));
    b.conn.execute(study, []).unwrap();
    a.sync();
    b.sync();
    a.sync();

    let day = today();
    for (n, d) in [("A", &a), ("B", &b)] {
        let g = &crate::goals::goal_status(&d.conn, &day).unwrap()[0];
        assert_eq!(
            (g.current, g.state.as_str()),
            (70 * 60, "achieved"),
            "{n}: combined"
        );
        let parts: Vec<(&str, i64)> = g
            .by_device
            .iter()
            .map(|p| (p.name.as_str(), p.current))
            .collect();
        assert_eq!(
            parts,
            [("Laptop", 40 * 60), ("Desktop", 30 * 60)],
            "{n}: per device"
        );
    }

    // The "goal achieved" notification: shown on the first device only.
    let g = &crate::goals::goal_status(&a.conn, &day).unwrap()[0];
    let (key, _, _) = crate::goals::goal_notice(g).unwrap();
    let shared = format!("goal:{}:achieved", g.uuid);
    assert!(db::mark_notified_everywhere(&a.conn, &key, &shared, &day).unwrap());
    assert!(!db::mark_notified_everywhere(&a.conn, &key, &shared, &day).unwrap());
    a.sync();
    b.sync();
    let gb = &crate::goals::goal_status(&b.conn, &day).unwrap()[0];
    let (key_b, _, _) = crate::goals::goal_notice(gb).unwrap();
    assert!(
        !db::mark_notified_everywhere(&b.conn, &key_b, &format!("goal:{}:achieved", gb.uuid), &day)
            .unwrap(),
        "the phone doesn't repeat it"
    );
}

#[test]
fn the_same_app_on_two_platforms_adds_up_and_devices_compare() {
    use crate::analytics as an;
    let (mut a, mut b) = pair();
    a.use_app("chrome.exe", (9, 0), (9, 30));
    a.use_app("Code.exe", (10, 0), (11, 0));
    b.use_app("com.android.chrome", (12, 0), (12, 20));
    b.use_app("com.whatsapp", (13, 0), (13, 5));
    a.sync();
    b.sync();
    a.sync();

    let day = today();
    let apps = an::app_usage(&a.conn, &day, &day).unwrap();
    let rows = an::combine_apps(&a.conn, apps, &day, &day).unwrap();
    let used: Vec<(&str, i64, usize)> = rows
        .iter()
        .filter(|r| r.secs > 0)
        .map(|r| (r.name.as_str(), r.secs, r.members.len()))
        .collect();
    assert_eq!(
        used,
        [
            ("Code.exe", 3600, 1),
            ("Chrome", 50 * 60, 2),
            ("WhatsApp", 5 * 60, 1)
        ]
        .map(|(n, s, m)| (if n == "WhatsApp" { "com.whatsapp" } else { n }, s, m)),
        "one Chrome total; apps without a match stay per platform"
    );
    let chrome = rows.iter().find(|r| r.name == "Chrome").unwrap();
    let parts: Vec<(&str, i64)> = chrome
        .devices
        .iter()
        .map(|d| (d.name.as_str(), d.secs))
        .collect();
    assert_eq!(parts, [("Laptop", 30 * 60), ("Desktop", 20 * 60)]);

    // One device at a time: no merging across platforms needed, only its own part.
    let ids = an::device_filter(&a.conn, Some(&b.id())).unwrap();
    let _v = db::device_view(&a.conn, ids.as_deref()).unwrap();
    let apps = an::app_usage(&a.conn, &day, &day).unwrap();
    let rows = an::combine_apps(&a.conn, apps, &day, &day).unwrap();
    let c = rows.iter().find(|r| r.name == "Chrome").unwrap();
    assert_eq!((c.secs, c.devices.len()), (20 * 60, 1));
    drop(_v);

    let d = chrono::Local::now().date_naive();
    let cmp = an::compare_devices(&a.conn, d, d).unwrap();
    let got: Vec<(&str, i64, Option<&str>)> = cmp
        .iter()
        .map(|x| (x.name.as_str(), x.active_secs, x.top_app.as_deref()))
        .collect();
    assert_eq!(
        got,
        [
            ("Laptop", 90 * 60, Some("Code.exe")),
            ("Desktop", 25 * 60, Some("com.android.chrome"))
        ]
    );
    // The comparison leaves no device view behind.
    assert_eq!(an::totals(&a.conn, &day, &day).unwrap().0, 115 * 60);
}

#[test]
fn focus_first_syncs_and_counts_every_devices_productive_time() {
    use crate::focusfirst::{self, Config};
    let (mut a, mut b) = pair();
    // A fixed time of day: the test must not depend on when it runs (just
    // after midnight there is no hour of work yet today).
    let noon = at((12, 0));
    let on = Config {
        enabled: true,
        mins: 60,
        ..Config::default()
    };
    focusfirst::set(&a.conn, on, None, noon).unwrap();
    a.sync();
    b.sync();
    let st = focusfirst::status(&b.conn, noon).unwrap();
    assert!(
        st.config.enabled && st.blocking,
        "B got the setting and blocks"
    );
    // The phone's block plan explains what's left.
    let plan = crate::phone::block_plan(&b.conn, noon).unwrap();
    let f = plan.focus.expect("Focus first in the block plan");
    assert!(
        f.note.as_deref().unwrap_or("").contains("1h more"),
        "{:?}",
        f.note
    );

    // An hour of productive work on B unlocks A too.
    b.use_app("Code.exe", (10, 0), (11, 5));
    b.sync();
    a.sync();
    assert!(
        !focusfirst::status(&a.conn, noon).unwrap().blocking,
        "earned on another device"
    );

    // Skipping on one device skips everywhere.
    let mut c = focusfirst::load(&a.conn).unwrap();
    c.mins = 600;
    focusfirst::set(&a.conn, c, None, noon).unwrap();
    assert!(focusfirst::status(&a.conn, noon).unwrap().blocking);
    thread::sleep(Duration::from_millis(5));
    focusfirst::skip_today(&a.conn, Some(focusfirst::GIVE_UP_PHRASE), noon).unwrap();
    a.sync();
    b.sync();
    assert!(focusfirst::status(&b.conn, noon).unwrap().skipped_today);
}

#[test]
fn secrets_are_stored_encrypted() {
    let d = device();
    let key = AccountKey::generate();
    let secrets = Secrets {
        refresh_token: "token-123".into(),
        account_key: key.clone(),
    };
    vault::save(&d.handle.data_dir, &secrets).unwrap();
    let raw = std::fs::read(d.handle.data_dir.join("sync-secrets.bin")).unwrap();
    assert!(
        !String::from_utf8_lossy(&raw).contains("token-123"),
        "not readable as plain text"
    );
    let back = vault::load(&d.handle.data_dir).unwrap();
    assert_eq!(back.refresh_token, "token-123");
    assert_eq!(back.account_key.bytes(), key.bytes());
}
// ------------------------------------------------------- wire snapshot

/// Replaces what changes from run to run (random IDs, clocks, today's date,
/// this computer's name, the app version) with stable placeholders.
struct Normalise {
    ids: HashMap<String, String>,
    today: String,
    name: String,
}

impl Normalise {
    fn new(conn: &Connection) -> Self {
        Normalise {
            ids: HashMap::new(),
            today: super::today(),
            name: device::name(conn),
        }
    }

    fn id(&mut self, v: &str) -> String {
        let n = self.ids.len() + 1;
        self.ids
            .entry(v.to_string())
            .or_insert_with(|| format!("<id{n}>"))
            .clone()
    }

    fn text(&mut self, v: &str) -> String {
        let is_id = v.len() == 36 && v.chars().all(|c| c.is_ascii_hexdigit() || c == '-');
        if is_id {
            return self.id(v);
        }
        let v = v
            .replace(&self.today, "<today>")
            .replace(&self.name, "<device name>");
        v.replace(env!("CARGO_PKG_VERSION"), "<version>")
    }

    fn value(&mut self, v: &Value) -> Value {
        match v {
            Value::String(s) => Value::String(self.text(s)),
            Value::Array(a) => Value::Array(a.iter().map(|x| self.value(x)).collect()),
            Value::Object(o) => {
                Value::Object(o.iter().map(|(k, x)| (k.clone(), self.value(x))).collect())
            }
            other => other.clone(),
        }
    }
}

/// One record of every kind, as a user would make them.
fn every_kind_of_record(conn: &Connection) {
    let day = "2026-11-18";
    let t = |h: u32, m: u32| {
        chrono::NaiveDate::from_ymd_opt(2026, 11, 18)
            .unwrap()
            .and_hms_opt(h, m, 0)
            .unwrap()
    };
    let (app, _) = db::get_or_create_app(
        conn,
        "code.exe",
        r"C:\VS\code.exe",
        || "VS Code".into(),
        t(9, 0),
    )
    .unwrap();
    let usage = db::insert_usage(conn, app, t(9, 0)).unwrap();
    db::update_span(conn, db::SpanKind::Usage, usage, t(9, 0), t(9, 30)).unwrap();
    let idle = db::insert_idle(conn, t(9, 30)).unwrap();
    db::update_span(conn, db::SpanKind::Idle, idle, t(9, 30), t(9, 40)).unwrap();
    let site = db::get_or_create_website(conn, "docs.rs", t(10, 0)).unwrap();
    let visit = db::insert_website_session(conn, site, "chrome", t(10, 0)).unwrap();
    db::update_span(conn, db::SpanKind::Website, visit, t(10, 0), t(10, 15)).unwrap();
    conn.execute(
        "INSERT INTO focus_sessions (label, kind, planned_secs, day, start_time, end_time, actual_secs,
             completed, block_distracting, mode, subject, goal_text, task, paused)
         VALUES ('Deep work', 'focus', 1500, ?1, '2026-11-18 11:00:00', '2026-11-18 11:25:00', 1500,
             1, 1, 'study', 'Maths', 'Chapter 3', NULL, 0)",
        params![day],
    )
    .unwrap();
    conn.execute(
        "INSERT INTO usage_limits (target_type, target_id, daily_limit_secs, warn_pct, action, label, members, period, day_secs)
         VALUES ('app', ?1, 3600, 75, 'warn_then_block', 'Coding', '[]', 'day', '[]')",
        params![app],
    )
    .unwrap();
    conn.execute(
        "INSERT INTO usage_limits (target_type, target_id, daily_limit_secs, action) VALUES ('website', ?1, 900, 'block')",
        params![site],
    )
    .unwrap();
    conn.execute(
        "INSERT INTO goals (kind, category_id, target, title, enabled)
         VALUES ('min_category', (SELECT id FROM categories WHERE name = 'Study'), 7200, 'Study', 1)",
        [],
    )
    .unwrap();
    let goal: i64 = conn
        .query_row("SELECT MAX(id) FROM goals", [], |r| r.get(0))
        .unwrap();
    crate::goals::toggle_check(conn, goal, day).unwrap();
    // A goal that was deleted: a tombstone.
    conn.execute(
        "INSERT INTO goals (kind, target, enabled) VALUES ('max_screen', 3600, 1)",
        [],
    )
    .unwrap();
    conn.execute("DELETE FROM goals WHERE kind = 'max_screen'", [])
        .unwrap();
    crate::profiles::save(
        conn,
        &crate::profiles::Profile {
            id: None,
            name: "Exams".into(),
            mode: "block".into(),
            categories: vec!["Social Media".into()],
            apps: vec!["steam.exe".into()],
            sites: vec!["reddit.com".into()],
            unblock_on_breaks: true,
            end_early: "strict".into(),
            builtin: false,
        },
    )
    .unwrap();
    conn.execute(
        "INSERT INTO focus_runs (plan, profile_uuid, start_utc, planned_end_utc, devices, origin, ended_utc, ended_early)
         VALUES (?1, NULL, 1763456400, 1763457900, '[\"*\"]', 'Laptop', 1763457000, 1)",
        params![serde_json::to_string(&focus_plan()).unwrap()],
    )
    .unwrap();
    crate::shared_store::set(
        conn,
        "focus_first",
        &json!({"enabled": true, "targetMins": 60}),
    )
    .unwrap();
    db::mark_notified_everywhere(conn, "goal:1:done", "goal:abc:done", day).unwrap();
    conn.execute(
        "UPDATE applications SET category_id = (SELECT id FROM categories WHERE name = 'Study') WHERE id = ?1",
        params![app],
    )
    .unwrap();
    conn.execute(
        "UPDATE websites SET category_id = (SELECT id FROM categories WHERE name = 'Education') WHERE id = ?1",
        params![site],
    )
    .unwrap();
    conn.execute(
        "INSERT INTO device_controls (target, uuid, pause_tracking, sync_enabled, hlc, version, synced_version)
         VALUES ('6f1c2a5e-0000-4000-8000-000000000001', '6f1c2a5e-0000-4000-8000-000000000002', 1, 1, '1:0:x', 1, 0)",
        [],
    )
    .unwrap();
}

/// The rows a device holds in every synced table, normalised.
fn synced_rows(conn: &Connection, n: &mut Normalise) -> Vec<String> {
    let tables = [
        "usage_sessions",
        "idle_periods",
        "website_sessions",
        "focus_sessions",
        "usage_limits",
        "goals",
        "goal_checks",
        "block_profiles",
        "focus_runs",
        "shared_settings",
        "shared_notices",
        "device_controls",
    ];
    let mut out = Vec::new();
    for t in tables {
        let mut stmt = conn
            .prepare(&format!("SELECT * FROM {t} ORDER BY rowid"))
            .unwrap();
        let cols: Vec<String> = stmt.column_names().map(|c| c.to_string()).collect();
        let mut rows = stmt.query([]).unwrap();
        while let Some(r) = rows.next().unwrap() {
            let mut fields = Vec::new();
            for (i, c) in cols.iter().enumerate() {
                let v: rusqlite::types::Value = r.get(i).unwrap();
                let shown = match v {
                    rusqlite::types::Value::Null => "null".to_string(),
                    _ if c == "hlc" || c == "cat_hlc" => "<hlc>".to_string(),
                    rusqlite::types::Value::Text(s) => n.text(&s),
                    rusqlite::types::Value::Integer(i) => i.to_string(),
                    other => format!("{other:?}"),
                };
                fields.push(format!("{c}={shown}"));
            }
            out.push(format!("{t}: {}", fields.join(" ")));
        }
    }
    for (t, key) in [("applications", "exe_name"), ("websites", "domain")] {
        let mut stmt = conn
            .prepare(&format!(
                "SELECT x.{key}, c.name FROM {t} x LEFT JOIN categories c ON c.id = x.category_id ORDER BY x.{key}"
            ))
            .unwrap();
        let rows: Vec<String> = stmt
            .query_map([], |r| {
                Ok(format!(
                    "{t}: {}={:?} category={:?}",
                    key,
                    r.get::<_, String>(0)?,
                    r.get::<_, Option<String>>(1)?
                ))
            })
            .unwrap()
            .map(Result::unwrap)
            .collect();
        out.extend(rows);
    }
    out
}

/// What sync sends for every kind of record, and what the other device
/// saves from it, must not change by accident: devices on older versions
/// read the same records. Update `testdata/sync_snapshot.txt` only for a
/// deliberate change of the format.
#[test]
fn what_is_sent_and_saved_stays_the_same() {
    let a = db::open_in_memory().unwrap();
    let b = db::open_in_memory().unwrap();
    every_kind_of_record(&a);
    let key = AccountKey::generate();
    let mut n = Normalise::new(&a);

    let sent = collect_pending(&a, &key, 10_000).unwrap();
    let mut lines = vec!["# sent".to_string()];
    for o in &sent {
        let body: Value = o.env.open(&key).unwrap();
        let id = n.text(&o.env.id);
        let day = n.text(&o.env.day);
        let body = n.value(&body);
        lines.push(format!(
            "{} {id} day={day} v={} hlc={} deleted={} {body}",
            o.env.kind,
            o.env.version,
            o.env.hlc.is_some(),
            o.env.deleted
        ));
    }
    let envelopes: Vec<Envelope> = sent.into_iter().map(|o| o.env).collect();
    let (applied, unreadable) = apply(&b, &key, &envelopes).unwrap();
    lines.push(format!(
        "# saved on the other device (applied {applied}, unreadable {unreadable})"
    ));
    lines.extend(synced_rows(&b, &mut n));
    let actual = lines.join("\n") + "\n";

    let path = Path::new(env!("CARGO_MANIFEST_DIR")).join("testdata/sync_snapshot.txt");
    let expected = std::fs::read_to_string(&path)
        .unwrap_or_default()
        .replace("\r\n", "\n");
    if actual != expected {
        let out = path.with_extension("actual.txt");
        std::fs::write(&out, &actual).unwrap();
        panic!(
            "sync records changed; compare {} with {} (rename it over the snapshot if the change is deliberate)",
            out.display(),
            path.display()
        );
    }
}
