//! Live timers in Windows' media card: the one music players use, in the
//! volume and quick-settings flyouts and on the lock screen.
//!
//! It shows the focus or study session (its breaks too), a LeetCode challenge,
//! an app or site opened by solving, and Focus first while it blocks. Play and
//! pause pause the session where that's allowed; next and previous switch
//! between timers when there are several. Laptop only.

use crate::state::Shared;
use chrono::NaiveDateTime;
use rusqlite::Connection;

/// One timer, as the card shows it.
#[derive(Debug, Clone, PartialEq, serde::Serialize, serde::Deserialize)]
pub struct Timer {
    /// Stays the same while the timer runs, to keep it selected.
    pub key: String,
    pub title: String,
    pub subtitle: String,
    pub total_secs: i64,
    pub done_secs: i64,
    pub paused: bool,
    /// The session can be paused (or resumed) from the card.
    pub pausable: bool,
}

/// "18:32" or "1:05:09"
pub fn clock(secs: i64) -> String {
    let s = secs.max(0);
    let (h, m, r) = (s / 3600, (s % 3600) / 60, s % 60);
    if h > 0 {
        format!("{h}:{m:02}:{r:02}")
    } else {
        format!("{m}:{r:02}")
    }
}

fn secs_between(from: NaiveDateTime, to: NaiveDateTime) -> i64 {
    (to - from).num_seconds().max(0)
}

/// Every timer running on this device right now, most important first.
pub fn timers(
    conn: &Connection,
    shared: &Shared,
    focus_first: Option<&crate::focusfirst::Status>,
    now: NaiveDateTime,
) -> Vec<Timer> {
    let mut out = Vec::new();
    if let Some(f) = crate::focus::status(shared) {
        let what = match f.phase {
            crate::focus::Phase::Break => "Break".to_string(),
            _ => {
                let word = if f.mode == "study" {
                    "Studying"
                } else {
                    "Focusing"
                };
                match f.subject.as_deref().filter(|s| !s.is_empty()) {
                    Some(s) => format!("{word}: {s}"),
                    None => format!("{word}: {}", f.label),
                }
            }
        };
        let mut parts = vec![if f.paused {
            format!("Paused · {} left", clock(f.remaining_secs))
        } else {
            format!("{} left", clock(f.remaining_secs))
        }];
        if f.rounds > 1 {
            parts.push(format!("Round {} of {}", f.round, f.rounds));
        }
        out.push(Timer {
            key: format!("focus:{}", f.started_at),
            title: what,
            subtitle: parts.join(" · "),
            total_secs: f.total_secs,
            done_secs: (f.total_secs - f.remaining_secs).clamp(0, f.total_secs),
            paused: f.paused,
            pausable: f.can_pause || f.paused,
        });
    }
    if let Some(c) = crate::challenges::running_here(conn) {
        if let Some(start) = crate::db::parse_time(&c.start) {
            let total = c.limit_mins * 60;
            let done = secs_between(start, now).min(total);
            let mut sub = format!("{} left", clock(total - done));
            if let Some(u) = &c.unlock {
                sub.push_str(&format!(" · opens {}", u.name));
            }
            if let Some(last) = c.last.as_deref().filter(|l| !l.is_empty()) {
                sub.push_str(&format!(" · last: {last}"));
            }
            out.push(Timer {
                key: format!("challenge:{}", c.id),
                title: format!("LeetCode: {}", c.title),
                subtitle: sub,
                total_secs: total,
                done_secs: done,
                paused: false,
                pausable: false,
            });
        }
    }
    for (u, until) in crate::challenges::open_until(conn, now).unwrap_or_default() {
        let total = crate::challenges::UNLOCK_OPEN_MINS * 60;
        let left = secs_between(now, until).min(total);
        out.push(Timer {
            key: format!("unlock:{}", u.key),
            title: format!("{} is open", u.name),
            subtitle: format!("{} left · earned on LeetCode", clock(left)),
            total_secs: total,
            done_secs: total - left,
            paused: false,
            pausable: false,
        });
    }
    if let Some(st) = focus_first.filter(|s| s.blocking) {
        let left = (st.target_secs - st.productive_secs).max(0);
        out.push(Timer {
            key: "focus_first".into(),
            title: "Focus first".into(),
            subtitle: format!(
                "{} of productive time to go",
                crate::focusfirst::fmt_left(left)
            ),
            total_secs: st.target_secs,
            done_secs: st.productive_secs.clamp(0, st.target_secs),
            paused: false,
            pausable: false,
        });
    }
    out
}

/// A button pressed on the card.
#[derive(Debug, Clone, Copy, PartialEq, serde::Serialize, serde::Deserialize)]
pub enum Press {
    Play,
    Pause,
    Next,
    Previous,
}

/// Which timer the card shows: the chosen one while it runs, else the first.
#[derive(Default)]
pub struct Selection {
    key: Option<String>,
}

impl Selection {
    pub fn pick<'a>(&mut self, list: &'a [Timer]) -> Option<&'a Timer> {
        let i = self
            .key
            .as_ref()
            .and_then(|k| list.iter().position(|t| &t.key == k))
            .unwrap_or(0);
        let t = list.get(i);
        self.key = t.map(|t| t.key.clone());
        t
    }

    /// Next (or previous) timer, going round.
    pub fn step(&mut self, list: &[Timer], by: i64) {
        if list.is_empty() {
            return;
        }
        let i = self
            .key
            .as_ref()
            .and_then(|k| list.iter().position(|t| &t.key == k))
            .unwrap_or(0) as i64;
        let n = list.len() as i64;
        self.key = Some(list[(((i + by) % n + n) % n) as usize].key.clone());
    }
}

/// What the card is doing, for `/v1/status` (no timer names, just the state).
static STATE: std::sync::Mutex<String> = std::sync::Mutex::new(String::new());

fn set_state(s: impl Into<String>) {
    if let Ok(mut v) = STATE.lock() {
        *v = s.into();
    }
}

/// "off", "idle", "showing 2 timers" or the error that keeps it from showing.
pub fn state() -> String {
    STATE.lock().map(|s| s.clone()).unwrap_or_default()
}

/// The card, kept up to date from the focus thread once a second.
///
/// Windows doesn't show media cards of programs running as administrator, as
/// FocusTrack does in Administrator mode. Then a copy of FocusTrack without
/// administrator rights shows it (see [`helper`]): this side writes the timer to
/// a file in the data folder, and the helper writes back the buttons pressed.
pub struct Card {
    sel: Selection,
    #[cfg(windows)]
    out: Option<Out>,
    /// When setting it up last failed: tried again a minute later.
    #[cfg(windows)]
    failed: Option<std::time::Instant>,
    #[cfg_attr(not(windows), allow(dead_code))]
    dir: std::path::PathBuf,
    focus_first: Option<crate::focusfirst::Status>,
}

#[cfg(windows)]
enum Out {
    Direct(imp::Smtc),
    Relay(Relay),
}

impl Card {
    /// `dir`: the data folder (the helper's files go in it).
    pub fn new(dir: std::path::PathBuf) -> Card {
        Card {
            sel: Selection::default(),
            #[cfg(windows)]
            out: None,
            #[cfg(windows)]
            failed: None,
            dir,
            focus_first: None,
        }
    }

    /// Focus first's latest status (the focus thread checks it every 10 s).
    pub fn set_focus_first(&mut self, st: Option<crate::focusfirst::Status>) {
        self.focus_first = st;
    }

    #[cfg(not(windows))]
    pub fn update(&mut self, _app: &tauri::AppHandle, _conn: &Connection, _shared: &Shared) {}

    #[cfg(windows)]
    pub fn update(&mut self, app: &tauri::AppHandle, conn: &Connection, shared: &Shared) {
        let now = chrono::Local::now().naive_local();
        let on = crate::db::get_setting(conn, SETTING)
            .ok()
            .flatten()
            .is_none_or(|v| v != "0");
        let list = if on {
            timers(conn, shared, self.focus_first.as_ref(), now)
        } else {
            Vec::new()
        };
        if self.out.is_none() {
            // Set up when there's first something to show.
            if list.is_empty() {
                set_state(if on { "idle" } else { "off" });
                return;
            }
            if self.failed.is_some_and(|t| t.elapsed().as_secs() < 60) {
                return;
            }
            let relay = crate::platform::is_elevated()
                || std::env::var_os("FOCUSTRACK_MEDIA_RELAY").is_some();
            let made = if relay {
                Ok(Out::Relay(Relay::new(self.dir.clone())))
            } else {
                main_hwnd(app)
                    .and_then(imp::Smtc::new)
                    .map(Out::Direct)
                    .map_err(|e| e.to_string())
            };
            match made {
                Ok(o) => self.out = Some(o),
                Err(e) => {
                    self.failed = Some(std::time::Instant::now());
                    set_state(format!("error: {e}"));
                    crate::applog!("[mediacard] Windows' media card isn't available: {e}");
                    return;
                }
            }
        }
        let Some(out) = self.out.as_mut() else {
            return;
        };
        let presses = match out {
            Out::Direct(c) => c.take_presses(),
            Out::Relay(r) => r.take_presses(),
        };
        // A press acts on the timer the card showed.
        let shown = self.sel.pick(&list).cloned();
        for p in presses {
            match p {
                Press::Next => self.sel.step(&list, 1),
                Press::Previous => self.sel.step(&list, -1),
                Press::Pause | Press::Play => {
                    if shown
                        .as_ref()
                        .is_some_and(|t| t.key.starts_with("focus:") && t.pausable)
                    {
                        let r = if p == Press::Pause {
                            crate::focus::pause(conn, shared, now)
                        } else {
                            crate::focus::unpause(conn, shared, now)
                        };
                        if let Err(e) = r {
                            crate::applog!("[mediacard] {e}");
                        }
                    }
                }
            }
        }
        // Again after a pause or a switch.
        let list = if on {
            timers(conn, shared, self.focus_first.as_ref(), now)
        } else {
            Vec::new()
        };
        let shown = self.sel.pick(&list).cloned();
        let relayed = matches!(out, Out::Relay(_));
        let done = match out {
            Out::Direct(c) => c
                .show(shown.as_ref(), list.len())
                .map_err(|e| e.to_string()),
            Out::Relay(r) => r.show(shown.as_ref(), list.len()),
        };
        match done {
            Ok(()) if list.is_empty() => set_state(if on { "idle" } else { "off" }),
            Ok(()) => set_state(format!(
                "showing {} timer(s){}",
                list.len(),
                if relayed { " through the helper" } else { "" }
            )),
            Err(e) => {
                set_state(format!("error: {e}"));
                crate::applog!("[mediacard] could not update: {e}");
            }
        }
    }
}

#[cfg(windows)]
fn main_hwnd(app: &tauri::AppHandle) -> windows::core::Result<windows::Win32::Foundation::HWND> {
    use tauri::Manager;
    app.get_webview_window("main")
        .and_then(|w| w.hwnd().ok())
        .map(|h| windows::Win32::Foundation::HWND(h.0 as _))
        .ok_or_else(|| {
            windows::core::Error::new(
                windows::core::HRESULT(0x80004005u32 as i32),
                "no main window",
            )
        })
}

/// `user_settings` key: "0" hides the card.
pub const SETTING: &str = "media_card";

/// What the app tells the helper: the timer to show.
#[derive(Debug, Clone, PartialEq, serde::Serialize, serde::Deserialize)]
struct Shown {
    timer: Option<Timer>,
    count: usize,
    /// Unix seconds: the helper leaves when this gets old.
    at: i64,
}

/// What the helper tells the app.
#[derive(Debug, Clone, Default, serde::Serialize, serde::Deserialize)]
struct Back {
    /// Unix seconds: it's still running.
    alive: i64,
    /// Counts presses, so each is acted on once.
    seq: u64,
    press: Option<Press>,
}

const SHOWN_FILE: &str = "mediacard-show.json";
const BACK_FILE: &str = "mediacard-back.json";

fn unix_now() -> i64 {
    chrono::Utc::now().timestamp()
}

fn read<T: serde::de::DeserializeOwned>(path: &std::path::Path) -> Option<T> {
    serde_json::from_slice(&std::fs::read(path).ok()?).ok()
}

/// Writes the whole file at once (a reader never sees half of it).
fn write<T: serde::Serialize>(path: &std::path::Path, v: &T) -> std::io::Result<()> {
    let tmp = path.with_extension("tmp");
    std::fs::write(&tmp, serde_json::to_vec(v).unwrap_or_default())?;
    std::fs::rename(&tmp, path)
}

/// The app's side of the helper.
#[cfg_attr(not(windows), allow(dead_code))]
struct Relay {
    dir: std::path::PathBuf,
    launched: Option<std::time::Instant>,
    seq: Option<u64>,
}

#[cfg_attr(not(windows), allow(dead_code))]
impl Relay {
    fn new(dir: std::path::PathBuf) -> Relay {
        Relay {
            dir,
            launched: None,
            seq: None,
        }
    }

    fn take_presses(&mut self) -> Vec<Press> {
        let b = read::<Back>(&self.dir.join(BACK_FILE)).unwrap_or_default();
        // Presses from before this app started don't count.
        let fresh = self.seq.is_some_and(|s| b.seq > s);
        self.seq = Some(b.seq);
        if fresh {
            b.press.into_iter().collect()
        } else {
            Vec::new()
        }
    }

    fn show(&mut self, t: Option<&Timer>, count: usize) -> Result<(), String> {
        let shown = Shown {
            timer: t.cloned(),
            count,
            at: unix_now(),
        };
        write(&self.dir.join(SHOWN_FILE), &shown).map_err(|e| e.to_string())?;
        if t.is_none() {
            return Ok(());
        }
        let alive = read::<Back>(&self.dir.join(BACK_FILE))
            .is_some_and(|b| (unix_now() - b.alive).abs() < 10);
        if !alive && self.launched.is_none_or(|l| l.elapsed().as_secs() >= 30) {
            self.launched = Some(std::time::Instant::now());
            launch_helper(&self.dir)?;
        }
        Ok(())
    }
}

/// Starts the helper without administrator rights: through Explorer, which
/// runs as the user even when FocusTrack runs as administrator.
#[cfg(windows)]
fn launch_helper(dir: &std::path::Path) -> Result<(), String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    if !crate::platform::is_elevated() {
        return std::process::Command::new(exe)
            .arg("--media-card")
            .arg(dir)
            .spawn()
            .map(|_| ())
            .map_err(|e| e.to_string());
    }
    let args = format!("--media-card \"{}\"", dir.display());
    imp::shell_execute_as_user(&exe.to_string_lossy(), &args)
        .map_err(|e| format!("can't start the helper: {e}"))
}

#[cfg(not(windows))]
fn launch_helper(_dir: &std::path::Path) -> Result<(), String> {
    Ok(())
}

/// `focustrack.exe --media-card <data folder>`: the helper. Shows what the app
/// writes, passes on the buttons pressed, and leaves when the app stops writing.
#[cfg(windows)]
pub mod helper {
    use super::*;

    pub fn run(dir: std::path::PathBuf) -> i32 {
        // One helper per data folder.
        let Some(_one) = imp::single(&dir) else {
            return 0;
        };
        let hwnd = match imp::hidden_window() {
            Ok(h) => h,
            Err(e) => {
                crate::applog!("[mediacard] helper window: {e}");
                return 1;
            }
        };
        let card = match imp::Smtc::new(hwnd) {
            Ok(c) => c,
            Err(e) => {
                crate::applog!("[mediacard] helper card: {e}");
                return 1;
            }
        };
        let mut back = read::<Back>(&dir.join(BACK_FILE)).unwrap_or_default();
        let mut idle_since: Option<i64> = None;
        loop {
            imp::pump();
            let now = unix_now();
            let shown = read::<Shown>(&dir.join(SHOWN_FILE));
            // The app stopped writing (quit or crashed): leave.
            let Some(shown) = shown.filter(|s| (now - s.at).abs() <= 20) else {
                let _ = card.show(None, 0);
                return 0;
            };
            if shown.timer.is_none() {
                // Nothing for a minute: leave. The app starts a helper again when needed.
                if now - *idle_since.get_or_insert(now) > 60 {
                    let _ = card.show(None, 0);
                    return 0;
                }
            } else {
                idle_since = None;
            }
            let _ = card.show(shown.timer.as_ref(), shown.count);
            let mut changed = back.alive != now;
            back.alive = now;
            if let Some(p) = card.take_presses().last() {
                back.seq += 1;
                back.press = Some(*p);
                changed = true;
            }
            if changed {
                let _ = write(&dir.join(BACK_FILE), &back);
            }
            std::thread::sleep(std::time::Duration::from_millis(250));
        }
    }
}

#[cfg(windows)]
mod imp {
    use super::{Press, Timer};
    use std::sync::{Arc, Mutex};
    use windows::core::{Interface, HSTRING};
    use windows::Foundation::{TimeSpan, TypedEventHandler};
    use windows::Media::{
        MediaPlaybackStatus, MediaPlaybackType, SystemMediaTransportControls,
        SystemMediaTransportControlsButton, SystemMediaTransportControlsButtonPressedEventArgs,
        SystemMediaTransportControlsTimelineProperties,
    };
    use windows::Storage::Streams::{
        DataWriter, InMemoryRandomAccessStream, RandomAccessStreamReference,
    };
    use windows::Win32::Foundation::HWND;
    use windows::Win32::System::WinRT::{
        ISystemMediaTransportControlsInterop, RoInitialize, RO_INIT_MULTITHREADED,
    };

    const ICON: &[u8] = include_bytes!("../icons/128x128.png");

    pub struct Smtc {
        controls: SystemMediaTransportControls,
        presses: Arc<Mutex<Vec<Press>>>,
        last: Mutex<Option<(Option<Timer>, usize)>>,
    }

    fn span(secs: i64) -> TimeSpan {
        TimeSpan {
            Duration: secs.max(0) * 10_000_000,
        }
    }

    impl Smtc {
        pub fn new(hwnd: HWND) -> windows::core::Result<Smtc> {
            unsafe {
                let _ = RoInitialize(RO_INIT_MULTITHREADED);
            }
            let interop = windows::core::factory::<
                SystemMediaTransportControls,
                ISystemMediaTransportControlsInterop,
            >()?;
            let controls: SystemMediaTransportControls = unsafe { interop.GetForWindow(hwnd)? };
            let presses = Arc::new(Mutex::new(Vec::new()));
            let sink = presses.clone();
            controls.ButtonPressed(&TypedEventHandler::<
                SystemMediaTransportControls,
                SystemMediaTransportControlsButtonPressedEventArgs,
            >::new(move |_, args| {
                if let Some(args) = args.as_ref() {
                    let p = match args.Button()? {
                        SystemMediaTransportControlsButton::Play => Some(Press::Play),
                        SystemMediaTransportControlsButton::Pause => Some(Press::Pause),
                        SystemMediaTransportControlsButton::Next => Some(Press::Next),
                        SystemMediaTransportControlsButton::Previous => Some(Press::Previous),
                        _ => None,
                    };
                    if let (Some(p), Ok(mut v)) = (p, sink.lock()) {
                        v.push(p);
                    }
                }
                Ok(())
            }))?;
            controls.SetIsStopEnabled(false)?;
            controls.SetIsFastForwardEnabled(false)?;
            controls.SetIsRewindEnabled(false)?;
            controls.SetIsRecordEnabled(false)?;
            controls.SetIsChannelUpEnabled(false)?;
            controls.SetIsChannelDownEnabled(false)?;
            let s = Smtc {
                controls,
                presses,
                last: Mutex::new(None),
            };
            if let Err(e) = s.set_icon() {
                crate::applog!("[mediacard] no icon: {e}");
            }
            Ok(s)
        }

        fn set_icon(&self) -> windows::core::Result<()> {
            let stream = InMemoryRandomAccessStream::new()?;
            let w = DataWriter::CreateDataWriter(&stream)?;
            w.WriteBytes(ICON)?;
            w.StoreAsync()?.join()?;
            w.FlushAsync()?.join()?;
            w.DetachStream()?;
            stream.Seek(0)?;
            let d = self.controls.DisplayUpdater()?;
            d.SetThumbnail(&RandomAccessStreamReference::CreateFromStream(
                &stream.cast::<windows::Storage::Streams::IRandomAccessStream>()?,
            )?)?;
            Ok(())
        }

        pub fn take_presses(&self) -> Vec<Press> {
            self.presses
                .lock()
                .map(|mut v| std::mem::take(&mut *v))
                .unwrap_or_default()
        }

        pub fn show(&self, t: Option<&Timer>, count: usize) -> windows::core::Result<()> {
            let now = (t.cloned(), count);
            if let Ok(mut last) = self.last.lock() {
                if last.as_ref() == Some(&now) {
                    return Ok(());
                }
                *last = Some(now);
            }
            let c = &self.controls;
            let Some(t) = t else {
                c.SetPlaybackStatus(MediaPlaybackStatus::Closed)?;
                c.SetIsEnabled(false)?;
                return Ok(());
            };
            c.SetIsEnabled(true)?;
            c.SetIsPlayEnabled(t.pausable)?;
            c.SetIsPauseEnabled(t.pausable)?;
            c.SetIsNextEnabled(count > 1)?;
            c.SetIsPreviousEnabled(count > 1)?;
            c.SetPlaybackStatus(if t.paused {
                MediaPlaybackStatus::Paused
            } else {
                MediaPlaybackStatus::Playing
            })?;
            let d = c.DisplayUpdater()?;
            d.SetType(MediaPlaybackType::Music)?;
            let m = d.MusicProperties()?;
            m.SetTitle(&HSTRING::from(&t.title))?;
            m.SetArtist(&HSTRING::from(&t.subtitle))?;
            m.SetAlbumTitle(&HSTRING::from(if count > 1 {
                format!("FocusTrack · {count} timers")
            } else {
                "FocusTrack".to_string()
            }))?;
            d.Update()?;
            let tl = SystemMediaTransportControlsTimelineProperties::new()?;
            tl.SetStartTime(span(0))?;
            tl.SetEndTime(span(t.total_secs))?;
            tl.SetMinSeekTime(span(0))?;
            tl.SetMaxSeekTime(span(0))?;
            tl.SetPosition(span(t.done_secs))?;
            c.UpdateTimelineProperties(&tl)?;
            Ok(())
        }
    }

    /// Runs `file args` as the signed-in user, through Explorer's own
    /// ShellExecute (Raymond Chen's way): not as administrator.
    pub fn shell_execute_as_user(file: &str, args: &str) -> windows::core::Result<()> {
        use windows::core::BSTR;
        use windows::Win32::System::Com::{
            CoCreateInstance, CoInitializeEx, IDispatch, IServiceProvider, CLSCTX_LOCAL_SERVER,
            COINIT_APARTMENTTHREADED,
        };
        use windows::Win32::System::Variant::VARIANT;
        use windows::Win32::UI::Shell::{
            IShellBrowser, IShellDispatch2, IShellFolderViewDual, IShellView, IShellWindows,
            SID_STopLevelBrowser, ShellWindows, SVGIO_BACKGROUND, SWC_DESKTOP, SWFO_NEEDDISPATCH,
        };
        // Its own thread: COM set up its way there, not on the focus thread.
        let (file, args) = (file.to_string(), args.to_string());
        std::thread::spawn(move || -> windows::core::Result<()> {
            unsafe {
                let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
                let windows: IShellWindows =
                    CoCreateInstance(&ShellWindows, None, CLSCTX_LOCAL_SERVER)?;
                let loc = VARIANT::from(0i32); // CSIDL_DESKTOP
                let root = VARIANT::default();
                let mut hwnd = 0i32;
                let disp: IDispatch =
                    windows.FindWindowSW(&loc, &root, SWC_DESKTOP, &mut hwnd, SWFO_NEEDDISPATCH)?;
                let sp: IServiceProvider = disp.cast()?;
                let browser: IShellBrowser = sp.QueryService(&SID_STopLevelBrowser)?;
                let view: IShellView = browser.QueryActiveShellView()?;
                let bg: IDispatch = view.GetItemObject(SVGIO_BACKGROUND)?;
                let folder: IShellFolderViewDual = bg.cast()?;
                let shell: IShellDispatch2 = folder.Application()?.cast()?;
                shell.ShellExecute(
                    &BSTR::from(file.as_str()),
                    &VARIANT::from(args.as_str()),
                    &VARIANT::from(""),
                    &VARIANT::from("open"),
                    &VARIANT::from(0i32), // hidden
                )
            }
        })
        .join()
        .unwrap_or_else(|_| Err(windows::core::Error::empty()))
    }

    unsafe extern "system" fn proc_(
        h: HWND,
        m: u32,
        w: windows::Win32::Foundation::WPARAM,
        l: windows::Win32::Foundation::LPARAM,
    ) -> windows::Win32::Foundation::LRESULT {
        unsafe { windows::Win32::UI::WindowsAndMessaging::DefWindowProcW(h, m, w, l) }
    }

    /// A window nobody sees: the card belongs to a window.
    pub fn hidden_window() -> windows::core::Result<HWND> {
        use windows::core::w;
        use windows::Win32::System::LibraryLoader::GetModuleHandleW;
        use windows::Win32::UI::WindowsAndMessaging::{
            CreateWindowExW, RegisterClassW, WINDOW_EX_STYLE, WNDCLASSW, WS_OVERLAPPEDWINDOW,
        };
        unsafe {
            let inst = GetModuleHandleW(None)?;
            let class = WNDCLASSW {
                lpfnWndProc: Some(proc_),
                hInstance: inst.into(),
                lpszClassName: w!("FocusTrackMediaCard"),
                ..Default::default()
            };
            RegisterClassW(&class);
            CreateWindowExW(
                WINDOW_EX_STYLE::default(),
                w!("FocusTrackMediaCard"),
                w!("FocusTrack timers"),
                WS_OVERLAPPEDWINDOW,
                0,
                0,
                0,
                0,
                None,
                None,
                Some(inst.into()),
                None,
            )
        }
    }

    /// Handles the window's messages, without waiting.
    pub fn pump() {
        use windows::Win32::UI::WindowsAndMessaging::{
            DispatchMessageW, PeekMessageW, TranslateMessage, MSG, PM_REMOVE,
        };
        unsafe {
            let mut msg = MSG::default();
            while PeekMessageW(&mut msg, None, 0, 0, PM_REMOVE).as_bool() {
                let _ = TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }
        }
    }

    /// Held while this helper runs; None if another one runs for `dir`.
    pub struct One(windows::Win32::Foundation::HANDLE);

    impl Drop for One {
        fn drop(&mut self) {
            unsafe {
                let _ = windows::Win32::Foundation::CloseHandle(self.0);
            }
        }
    }

    pub fn single(dir: &std::path::Path) -> Option<One> {
        use std::hash::{Hash, Hasher};
        use windows::Win32::Foundation::{GetLastError, ERROR_ALREADY_EXISTS};
        use windows::Win32::System::Threading::CreateMutexW;
        let mut h = std::collections::hash_map::DefaultHasher::new();
        dir.to_string_lossy().to_lowercase().hash(&mut h);
        let name = HSTRING::from(format!("Local\\FocusTrackMediaCard-{:x}", h.finish()));
        unsafe {
            let m = CreateMutexW(None, true, &name).ok()?;
            if GetLastError() == ERROR_ALREADY_EXISTS {
                let _ = windows::Win32::Foundation::CloseHandle(m);
                return None;
            }
            Some(One(m))
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn t(key: &str) -> Timer {
        Timer {
            key: key.into(),
            title: key.into(),
            subtitle: String::new(),
            total_secs: 60,
            done_secs: 0,
            paused: false,
            pausable: false,
        }
    }

    #[test]
    fn clock_text() {
        assert_eq!(clock(65), "1:05");
        assert_eq!(clock(3909), "1:05:09");
        assert_eq!(clock(-3), "0:00");
    }

    #[test]
    fn switching_goes_round_and_keeps_the_choice() {
        let list = vec![t("a"), t("b"), t("c")];
        let mut s = Selection::default();
        assert_eq!(s.pick(&list).unwrap().key, "a");
        s.step(&list, 1);
        assert_eq!(s.pick(&list).unwrap().key, "b");
        s.step(&list, -1);
        s.step(&list, -1);
        assert_eq!(s.pick(&list).unwrap().key, "c");
        // The chosen one ends: back to the first.
        assert_eq!(s.pick(&list[..2]).unwrap().key, "a");
    }
}
