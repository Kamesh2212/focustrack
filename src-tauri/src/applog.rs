//! App log. Release builds have no console (`windows_subsystem`), so what the
//! background loops report would be lost: [`applog!`] writes it to
//! `focustrack.log` in FocusTrack's data folder as well as to stderr. The file
//! stays small: past [`MAX_BYTES`] it moves to `focustrack.old.log`.

use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::OnceLock;

/// Each log file is kept under this; the one before is kept as `*.old.log`.
pub const MAX_BYTES: u64 = 256 * 1024;

static PATH: OnceLock<PathBuf> = OnceLock::new();

/// Starts writing to the data folder's log. Before this (and in helper
/// processes that never call it) lines only go to stderr.
pub fn init(data_dir: &Path) {
    let _ = PATH.set(data_dir.join("focustrack.log"));
}

/// One line, with the time. Use [`applog!`](crate::applog!) rather than this.
pub fn write(line: &str) {
    eprintln!("{line}");
    if let Some(path) = PATH.get() {
        let at = chrono::Local::now().format("%Y-%m-%d %H:%M:%S");
        append_capped(path, &format!("{at} {line}\n"));
    }
}

/// Appends to a log, moving a full one aside first (`x.log` → `x.old.log`).
/// Never panics: logging must not take FocusTrack down.
pub fn append_capped(path: &Path, text: &str) {
    if std::fs::metadata(path).is_ok_and(|m| m.len() > MAX_BYTES) {
        let _ = std::fs::rename(path, path.with_extension("old.log"));
    }
    if let Ok(mut f) = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(path)
    {
        let _ = f.write_all(text.as_bytes());
        let _ = f.flush();
    }
}

/// `applog!("[tracker] insert failed: {e}")`: like `eprintln!`, and kept in
/// the app log too.
#[macro_export]
macro_rules! applog {
    ($($arg:tt)*) => {
        $crate::applog::write(&format!($($arg)*))
    };
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_full_log_moves_aside_and_a_new_one_starts() {
        let dir = std::env::temp_dir().join(format!("ft-applog-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let log = dir.join("focustrack.log");
        append_capped(&log, "one\n");
        append_capped(&log, "two\n");
        assert_eq!(std::fs::read_to_string(&log).unwrap(), "one\ntwo\n");
        std::fs::write(&log, vec![b'x'; MAX_BYTES as usize + 1]).unwrap();
        append_capped(&log, "three\n");
        assert!(dir.join("focustrack.old.log").exists());
        assert_eq!(std::fs::read_to_string(&log).unwrap(), "three\n");
        let _ = std::fs::remove_dir_all(&dir);
    }
}
