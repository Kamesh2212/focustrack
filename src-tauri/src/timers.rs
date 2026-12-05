//! Every timer running on this device, from one place: the media card shows
//! them all, the pop-up follows the sessions among them.

use crate::state::Shared;
use chrono::NaiveDateTime;
use rusqlite::Connection;

/// What a timer counts down.
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
pub enum Kind {
    /// A focus or study session, all its rounds and breaks.
    Focus,
    /// A LeetCode challenge.
    Challenge,
    /// An app or site opened by solving.
    Unlock,
    /// Focus first, while it blocks.
    FocusFirst,
}

impl Kind {
    /// Sessions get the pop-up; the other timers are only on the card.
    pub fn opens_popup(self) -> bool {
        matches!(self, Kind::Focus | Kind::Challenge)
    }
}

/// One running timer, as the media card and the pop-up see it.
#[derive(Debug, Clone, PartialEq, serde::Serialize, serde::Deserialize)]
pub struct Timer {
    /// Stays the same while the timer runs, to keep it selected.
    pub key: String,
    pub kind: Kind,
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
pub fn running(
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
            key: "focus".into(),
            kind: Kind::Focus,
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
                kind: Kind::Challenge,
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
            kind: Kind::Unlock,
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
            kind: Kind::FocusFirst,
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

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db;

    #[test]
    fn clock_text() {
        assert_eq!(clock(65), "1:05");
        assert_eq!(clock(3909), "1:05:09");
        assert_eq!(clock(-3), "0:00");
    }

    #[test]
    fn nothing_running_means_no_timers() {
        let conn = db::open_in_memory().unwrap();
        let shared = Shared::new(false, 300);
        let now = chrono::Local::now().naive_local();
        assert!(running(&conn, &shared, None, now).is_empty());
    }

    #[test]
    fn only_sessions_open_the_popup() {
        assert!(Kind::Focus.opens_popup());
        assert!(Kind::Challenge.opens_popup());
        assert!(!Kind::Unlock.opens_popup());
        assert!(!Kind::FocusFirst.opens_popup());
    }
}
