//! Live timers in Windows' media card: the one music players use, in the
//! volume and quick-settings flyouts and on the lock screen.
//!
//! It shows the focus or study session (its breaks too), a LeetCode challenge,
//! an app or site opened by solving, and Focus first while it blocks. Play and
//! pause pause the session where that's allowed; next and previous switch
//! between timers when there are several. Laptop only.

use crate::tracker::Shared;
use chrono::NaiveDateTime;
use rusqlite::Connection;

/// One timer, as the card shows it.
#[derive(Debug, Clone, PartialEq)]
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
#[derive(Debug, Clone, Copy, PartialEq)]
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

/// The card, kept up to date from the focus thread once a second.
pub struct Card {
    sel: Selection,
    #[cfg(windows)]
    imp: Option<imp::Smtc>,
    #[cfg(windows)]
    tried: bool,
    focus_first: Option<crate::focusfirst::Status>,
}

impl Card {
    pub fn new() -> Card {
        Card {
            sel: Selection::default(),
            #[cfg(windows)]
            imp: None,
            #[cfg(windows)]
            tried: false,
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
        if self.imp.is_none() {
            // Created when there's first something to show.
            if list.is_empty() || self.tried {
                return;
            }
            self.tried = true;
            match imp::Smtc::new(app) {
                Ok(s) => self.imp = Some(s),
                Err(e) => {
                    eprintln!("[mediacard] Windows' media card isn't available: {e}");
                    return;
                }
            }
        }
        let Some(card) = self.imp.as_ref() else {
            return;
        };
        let mut presses = card.take_presses();
        // A press acts on the timer the card showed.
        let shown = self.sel.pick(&list).cloned();
        for p in presses.drain(..) {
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
                            eprintln!("[mediacard] {e}");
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
        if let Err(e) = card.show(shown.as_ref(), list.len()) {
            eprintln!("[mediacard] could not update: {e}");
        }
    }
}

impl Default for Card {
    fn default() -> Self {
        Card::new()
    }
}

/// `user_settings` key: "0" hides the card.
pub const SETTING: &str = "media_card";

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
        pub fn new(app: &tauri::AppHandle) -> windows::core::Result<Smtc> {
            use tauri::Manager;
            let hwnd = app
                .get_webview_window("main")
                .and_then(|w| w.hwnd().ok())
                .map(|h| HWND(h.0 as _))
                .ok_or_else(|| {
                    windows::core::Error::from_hresult(windows::core::HRESULT(0x80004005u32 as i32))
                })?;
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
                eprintln!("[mediacard] no icon: {e}");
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
