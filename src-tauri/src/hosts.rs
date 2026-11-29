//! Blocking websites in every browser (#9): while sites are blocked (a limit
//! reached, a focus session, Focus first), FocusTrack lists them in Windows'
//! `hosts` file so they can't load anywhere: private windows, browsers without
//! the extension, other apps. Needs Administrator mode (the file is protected).
//! FocusTrack only ever touches its own marked section and removes it when
//! nothing is blocked or it stops.

use std::path::PathBuf;

const BEGIN: &str =
    "# >>> FocusTrack: blocked sites (managed by FocusTrack; removed when nothing is blocked)";
const END: &str = "# <<< FocusTrack";
/// More than this many sites isn't a hosts-file job; the extension still blocks the rest.
const MAX_DOMAINS: usize = 500;

pub fn path() -> PathBuf {
    let root = std::env::var("SystemRoot").unwrap_or_else(|_| r"C:\Windows".into());
    PathBuf::from(root).join(r"System32\drivers\etc\hosts")
}

/// A plain domain like `youtube.com` (no wildcards, ports, paths or local names).
pub fn valid_domain(d: &str) -> bool {
    let d = d.trim();
    d.len() <= 253
        && d.contains('.')
        && !d.starts_with('.')
        && !d.ends_with('.')
        && d.chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '-')
        && !matches!(d, "localhost" | "localhost.localdomain")
        && !d.ends_with(".local")
        && !d.split('.').all(|p| p.chars().all(|c| c.is_ascii_digit())) // not an IP address
}

/// The names to block for one site: itself plus the usual `www.` and `m.`
/// (the hosts file has no wildcards).
fn names(domain: &str) -> Vec<String> {
    let d = domain.trim().to_ascii_lowercase();
    let base = d
        .strip_prefix("www.")
        .or_else(|| d.strip_prefix("m."))
        .unwrap_or(&d)
        .to_string();
    vec![base.clone(), format!("www.{base}"), format!("m.{base}")]
}

/// FocusTrack's section for `domains` (empty when there's nothing to block).
pub fn section(domains: &[String]) -> Vec<String> {
    let mut all: Vec<String> = domains
        .iter()
        .filter(|d| valid_domain(d))
        .take(MAX_DOMAINS)
        .flat_map(|d| names(d))
        .collect();
    all.sort();
    all.dedup();
    if all.is_empty() {
        return Vec::new();
    }
    let mut out = vec![BEGIN.to_string()];
    for n in &all {
        out.push(format!("0.0.0.0 {n}"));
        out.push(format!(":: {n}"));
    }
    out.push(END.to_string());
    out
}

/// `original` with FocusTrack's section replaced by one for `domains`
/// (removed when `domains` is empty). Everything else stays as it was.
pub fn rewrite(original: &str, domains: &[String]) -> String {
    let nl = if original.contains("\r\n") {
        "\r\n"
    } else {
        "\n"
    };
    let mut kept: Vec<&str> = Vec::new();
    let mut inside = false;
    for line in original.lines() {
        let t = line.trim();
        if t == BEGIN {
            inside = true;
        } else if inside && t == END {
            inside = false;
        } else if !inside {
            kept.push(line);
        }
    }
    while kept.last().is_some_and(|l| l.trim().is_empty()) {
        kept.pop();
    }
    let mut out = kept.join(nl);
    let sec = section(domains);
    if !sec.is_empty() {
        if !out.is_empty() {
            out.push_str(nl);
            out.push_str(nl);
        }
        out.push_str(&sec.join(nl));
    }
    out.push_str(nl);
    out
}

/// Writes the section for `domains` if it changed, then clears Windows' DNS
/// cache so it takes effect. Returns whether the file changed.
pub fn apply(domains: &[String]) -> std::io::Result<bool> {
    let p = path();
    let original = std::fs::read_to_string(&p)?;
    let updated = rewrite(&original, domains);
    if updated == original {
        return Ok(false);
    }
    std::fs::write(&p, updated)?;
    flush_dns();
    Ok(true)
}

fn flush_dns() {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        let _ = std::process::Command::new("ipconfig")
            .arg("/flushdns")
            .creation_flags(CREATE_NO_WINDOW)
            .status();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const WINDOWS_DEFAULT: &str =
        "# Copyright (c) 1993-2009 Microsoft Corp.\r\n#\r\n# 127.0.0.1       localhost\r\n";

    #[test]
    fn adds_and_removes_only_its_own_section() {
        let blocked = rewrite(
            WINDOWS_DEFAULT,
            &["youtube.com".into(), "www.reddit.com".into()],
        );
        assert!(
            blocked.starts_with(WINDOWS_DEFAULT.trim_end()),
            "the original lines stay first"
        );
        for line in [
            "0.0.0.0 youtube.com",
            "0.0.0.0 www.youtube.com",
            "0.0.0.0 m.youtube.com",
            ":: youtube.com",
            "0.0.0.0 reddit.com",
            "0.0.0.0 www.reddit.com",
        ] {
            assert!(blocked.lines().any(|l| l == line), "{line}");
        }
        assert!(blocked.contains("\r\n"), "keeps Windows line endings");
        // Updating replaces the section; it never duplicates.
        let again = rewrite(&blocked, &["youtube.com".into()]);
        assert_eq!(again.matches(BEGIN).count(), 1);
        assert!(!again.contains("reddit.com"));
        // Nothing blocked: back to exactly the original file.
        assert_eq!(rewrite(&again, &[]), WINDOWS_DEFAULT);
        assert_eq!(
            rewrite(WINDOWS_DEFAULT, &[]),
            WINDOWS_DEFAULT,
            "no change when there's nothing to do"
        );
    }

    #[test]
    fn keeps_the_users_own_entries_around_it() {
        let mine = "127.0.0.1 localhost\n10.0.0.5 nas.home\n";
        let blocked = rewrite(mine, &["x.com".into()]);
        let user_after = format!("{blocked}192.168.1.9 printer.home\n");
        let cleared = rewrite(&user_after, &[]);
        assert!(cleared.contains("nas.home") && cleared.contains("printer.home"));
        assert!(!cleared.contains("x.com") && !cleared.contains("FocusTrack"));
    }

    #[test]
    fn refuses_names_that_arent_plain_domains() {
        for bad in [
            "localhost",
            "192.168.1.1",
            "nas.local",
            "*.youtube.com",
            "youtube.com/watch",
            "a b.com",
            ".com",
            "com.",
        ] {
            assert!(!valid_domain(bad), "{bad}");
        }
        assert!(valid_domain("news.ycombinator.com"));
        assert!(section(&["localhost".into(), "10.0.0.1".into()]).is_empty());
    }
}
