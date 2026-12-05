//! What a Tauri command answers when it fails: `{ "code": "...", "message": "..." }`.
//! The UI shows `message`; `code` says what kind of failure it was, so the UI
//! can react without reading the text (see `CommandError` in `lib/api.ts`).

use serde::Serialize;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Code {
    /// The request can't be done as asked; the message says what to change.
    Invalid,
    /// Reading or saving FocusTrack's data failed.
    Database,
    /// Anything else that went wrong (the system, a lock, a file).
    Failed,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct CmdError {
    pub code: Code,
    pub message: String,
}

impl CmdError {
    pub fn new(code: Code, message: impl Into<String>) -> Self {
        Self {
            code,
            message: message.into(),
        }
    }
}

impl std::fmt::Display for CmdError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.message)
    }
}

/// The modules' own error text is written for the user: "No unlocks left today".
impl From<String> for CmdError {
    fn from(message: String) -> Self {
        Self::new(Code::Invalid, message)
    }
}

impl From<&str> for CmdError {
    fn from(message: &str) -> Self {
        Self::new(Code::Invalid, message)
    }
}

impl From<rusqlite::Error> for CmdError {
    fn from(e: rusqlite::Error) -> Self {
        Self::new(
            Code::Database,
            format!("Couldn't read or save FocusTrack's data ({e})"),
        )
    }
}

impl<T> From<std::sync::PoisonError<T>> for CmdError {
    fn from(_: std::sync::PoisonError<T>) -> Self {
        Self::new(
            Code::Failed,
            "FocusTrack hit an internal error. Restart it and try again.",
        )
    }
}

macro_rules! failed_from {
    ($($t:ty),*) => {$(
        impl From<$t> for CmdError {
            fn from(e: $t) -> Self {
                Self::new(Code::Failed, e.to_string())
            }
        }
    )*};
}
failed_from!(
    std::io::Error,
    serde_json::Error,
    tauri::Error,
    tauri_plugin_opener::Error
);
// Start with Windows exists on computers only; the plugin has no error type on phones.
#[cfg(desktop)]
failed_from!(tauri_plugin_autostart::Error);

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_ui_gets_a_code_and_a_message() {
        let json = |e: CmdError| serde_json::to_string(&e).unwrap();
        assert_eq!(
            json("No unlocks left today".into()),
            r#"{"code":"invalid","message":"No unlocks left today"}"#
        );
        let db: CmdError = rusqlite::Error::QueryReturnedNoRows.into();
        assert_eq!(db.code, Code::Database);
        assert!(db
            .message
            .starts_with("Couldn't read or save FocusTrack's data"));
        let lock = std::sync::Mutex::new(());
        let poisoned = std::thread::scope(|s| {
            s.spawn(|| {
                let _g = lock.lock().unwrap();
                panic!("poison it");
            })
            .join()
            .ok();
            lock.lock().map(|_| ()).map_err(CmdError::from)
        });
        assert_eq!(poisoned.unwrap_err().code, Code::Failed);
    }
}
