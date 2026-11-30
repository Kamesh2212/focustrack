//! Crash log. Release builds use `panic = "abort"`, so an unexpected error ends
//! FocusTrack at once and Windows only records an exception code (0xc0000409).
//! Before that happens, this writes what went wrong and where (source file and
//! line) to `crash.log` in FocusTrack's data folder.

use std::io::Write;
use std::path::{Path, PathBuf};

/// The log is kept small: when it grows past this, it moves to `crash.old.log`.
const MAX_BYTES: u64 = 256 * 1024;

pub fn install(data_dir: PathBuf) {
    let path = data_dir.join("crash.log");
    let previous = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        let payload = info.payload();
        let message = payload
            .downcast_ref::<&str>()
            .map(|s| s.to_string())
            .or_else(|| payload.downcast_ref::<String>().cloned())
            .unwrap_or_else(|| "(no message)".into());
        let place = info
            .location()
            .map(|l| format!("{}:{}:{}", l.file(), l.line(), l.column()))
            .unwrap_or_else(|| "unknown place".into());
        let thread = std::thread::current();
        let mut backtrace = std::backtrace::Backtrace::force_capture().to_string();
        // Cut at a character boundary: a second panic in here would lose the log.
        let mut cut = backtrace.len().min(8 * 1024);
        while !backtrace.is_char_boundary(cut) {
            cut -= 1;
        }
        backtrace.truncate(cut);
        record(
            &path,
            &entry(
                thread.name().unwrap_or("unnamed"),
                &place,
                &message,
                &backtrace,
            ),
        );
        previous(info);
    }));
}

fn entry(thread: &str, place: &str, message: &str, backtrace: &str) -> String {
    format!(
        "{} FocusTrack {} ({}): thread '{thread}' panicked at {place}\n  {message}\n{backtrace}\n\n",
        chrono::Local::now().format("%Y-%m-%d %H:%M:%S"),
        env!("CARGO_PKG_VERSION"),
        std::env::consts::OS,
    )
}

/// Appends to the log, moving a full one aside first. Never panics itself.
fn record(path: &Path, text: &str) {
    if std::fs::metadata(path).is_ok_and(|m| m.len() > MAX_BYTES) {
        let _ = std::fs::rename(path, path.with_file_name("crash.old.log"));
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn records_and_rotates() {
        let dir = std::env::temp_dir().join(format!("ft-crash-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let log = dir.join("crash.log");
        let e = entry("focustrack-tracker", "src/tracker.rs:10:5", "boom", "");
        assert!(e.contains("thread 'focustrack-tracker' panicked at src/tracker.rs:10:5"));
        assert!(e.contains("  boom"));
        record(&log, &e);
        record(&log, &e);
        assert_eq!(
            std::fs::read_to_string(&log)
                .unwrap()
                .matches("boom")
                .count(),
            2
        );
        // Full: moved aside, a fresh log starts.
        std::fs::write(&log, vec![b'x'; MAX_BYTES as usize + 1]).unwrap();
        record(&log, &e);
        assert!(dir.join("crash.old.log").exists());
        assert_eq!(std::fs::read_to_string(&log).unwrap(), e);
        let _ = std::fs::remove_dir_all(&dir);
    }
}
