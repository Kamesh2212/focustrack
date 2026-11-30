//! Administrator mode (#5, Genshin Impact report).
//!
//! Some games run as administrator (Genshin Impact, many anti-cheat titles).
//! Windows doesn't let a normal app close them, so blocking needs FocusTrack to
//! run as administrator too. Turning this on creates a scheduled task (one UAC
//! prompt) that starts FocusTrack with highest privileges at sign-in, and
//! restarts FocusTrack that way. Turning it off removes the task.

use crate::platform;
use std::io::{Read, Write};
use std::net::TcpStream;
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

const TASK: &str = "FocusTrack";
#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

fn hidden(cmd: &mut Command) -> &mut Command {
    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);
    cmd
}

/// This copy fell back to running without administrator rights because the
/// task didn't start it (e.g. an old task that Windows holds back on battery).
static HELD_BACK: AtomicBool = AtomicBool::new(false);

pub fn held_back() -> bool {
    HELD_BACK.load(Ordering::SeqCst)
}

pub fn task_installed() -> bool {
    hidden(Command::new("schtasks").args(["/Query", "/TN", TASK]))
        .output()
        .map(|o| o.status.success())
        .unwrap_or(false)
}

fn xml_escape(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&apos;")
}

/// The start-up task. Windows' defaults for `schtasks /Create` don't suit an app
/// that runs all day: it wouldn't start on battery, was stopped when the
/// charger was unplugged, was ended after 72 hours and ran at below-normal
/// priority. `user` limits the sign-in trigger to this account.
pub fn task_xml(exe: &str, user: Option<&str>, highest: bool) -> String {
    let trigger_user = user
        .map(|u| format!("\n      <UserId>{}</UserId>", xml_escape(u)))
        .unwrap_or_default();
    let run_level = if highest {
        "HighestAvailable"
    } else {
        "LeastPrivilege"
    };
    format!(
        r#"<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo>
    <Description>{MARKER}</Description>
  </RegistrationInfo>
  <Triggers>
    <LogonTrigger>
      <Enabled>true</Enabled>{trigger_user}
    </LogonTrigger>
  </Triggers>
  <Principals>
    <Principal id="Author">
      <LogonType>InteractiveToken</LogonType>
      <RunLevel>{run_level}</RunLevel>
    </Principal>
  </Principals>
  <Settings>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <AllowHardTerminate>true</AllowHardTerminate>
    <StartWhenAvailable>false</StartWhenAvailable>
    <RunOnlyIfNetworkAvailable>false</RunOnlyIfNetworkAvailable>
    <IdleSettings>
      <StopOnIdleEnd>false</StopOnIdleEnd>
      <RestartOnIdle>false</RestartOnIdle>
    </IdleSettings>
    <AllowStartOnDemand>true</AllowStartOnDemand>
    <Enabled>true</Enabled>
    <Hidden>false</Hidden>
    <RunOnlyIfIdle>false</RunOnlyIfIdle>
    <WakeToRun>false</WakeToRun>
    <ExecutionTimeLimit>PT0S</ExecutionTimeLimit>
    <Priority>5</Priority>
    <RestartOnFailure>
      <Interval>PT1M</Interval>
      <Count>3</Count>
    </RestartOnFailure>
  </Settings>
  <Actions Context="Author">
    <Exec>
      <Command>"{exe}"</Command>
      <Arguments>--minimized</Arguments>
    </Exec>
  </Actions>
</Task>
"#,
        exe = xml_escape(exe),
    )
}

/// Marks tasks made by this version (older ones are replaced, see `task_outdated`).
const MARKER: &str = "Starts FocusTrack with administrator rights at sign-in (v2).";

/// This account, for the sign-in trigger.
fn this_user() -> Option<String> {
    let user = std::env::var("USERNAME").ok().filter(|u| !u.is_empty())?;
    Some(match std::env::var("USERDOMAIN") {
        Ok(d) if !d.is_empty() => format!("{d}\\{user}"),
        _ => user,
    })
}

/// Writes the task definition where `schtasks /XML` can read it (UTF-16 with BOM).
fn write_task_file(xml: &str) -> Result<std::path::PathBuf, String> {
    let path = std::env::temp_dir().join(format!("focustrack-task-{}.xml", std::process::id()));
    let mut bytes = vec![0xFF, 0xFE];
    bytes.extend(xml.encode_utf16().flat_map(|u| u.to_le_bytes()));
    std::fs::write(&path, bytes).map_err(|e| e.to_string())?;
    Ok(path)
}

fn create_args(file: &std::path::Path) -> String {
    format!(r#"/Create /TN {TASK} /XML "{}" /F"#, file.display())
}

/// The task's definition as Windows has it, if it's set up.
fn task_definition() -> Option<String> {
    let out = hidden(Command::new("schtasks").args(["/Query", "/TN", TASK, "/XML"]))
        .output()
        .ok()?;
    out.status
        .success()
        .then(|| String::from_utf8_lossy(&out.stdout).into_owned())
}

/// Made by an older FocusTrack (Windows' defaults: held back on battery), or
/// for another copy of FocusTrack.
pub fn task_outdated() -> bool {
    let Some(def) = task_definition() else {
        return false;
    };
    let exe = std::env::current_exe()
        .map(|e| e.to_string_lossy().to_lowercase())
        .unwrap_or_default();
    !def.contains(MARKER) || (!exe.is_empty() && !def.to_lowercase().contains(&exe))
}

/// Asks for administrator permission and creates the start-up task.
pub fn enable() -> Result<(), String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let file = write_task_file(&task_xml(
        &exe.to_string_lossy(),
        this_user().as_deref(),
        true,
    ))?;
    let result = platform::run_elevated("schtasks.exe", &create_args(&file));
    let _ = std::fs::remove_file(&file);
    match result {
        Some(0) => Ok(()),
        Some(code) => Err(format!(
            "Windows couldn't create the start-up task (code {code})"
        )),
        None => Err("Administrator permission wasn't given".into()),
    }
}

/// Running as administrator with a task from an older version: replace it
/// with the current settings (no prompt needed, this copy has the rights).
pub fn upgrade_task() {
    if !platform::is_elevated() || !task_outdated() {
        return;
    }
    let Ok(exe) = std::env::current_exe() else {
        return;
    };
    if let Ok(file) = write_task_file(&task_xml(
        &exe.to_string_lossy(),
        this_user().as_deref(),
        true,
    )) {
        let _ = hidden(Command::new("schtasks").args([
            "/Create",
            "/TN",
            TASK,
            "/XML",
            &file.to_string_lossy(),
            "/F",
        ]))
        .status();
        let _ = std::fs::remove_file(&file);
    }
}

pub fn disable() -> Result<(), String> {
    match platform::run_elevated("schtasks.exe", &format!("/Delete /TN {TASK} /F")) {
        Some(0) => Ok(()),
        Some(code) => Err(format!(
            "Windows couldn't remove the start-up task (code {code})"
        )),
        None => Err("Administrator permission wasn't given".into()),
    }
}

/// Starts the administrator copy (via the task) after this one has quit.
pub fn restart_elevated() {
    let _ = hidden(Command::new("powershell.exe").args([
        "-NoProfile",
        "-Command",
        &format!("Start-Sleep -Seconds 2; schtasks /Run /TN {TASK}"),
    ]))
    .spawn();
}

/// Starts a normal (non-administrator) copy after this one has quit.
/// Going through Explorer drops administrator rights.
pub fn restart_normal() {
    if let Ok(exe) = std::env::current_exe() {
        let _ = hidden(Command::new("powershell.exe").args([
            "-NoProfile",
            "-Command",
            &format!(
                "Start-Sleep -Seconds 2; explorer.exe '{}'",
                exe.to_string_lossy()
            ),
        ]))
        .spawn();
    }
}

/// Asks a running FocusTrack (on the local API) to show its window.
pub fn ask_running_copy_to_show() -> bool {
    let Ok(mut s) = TcpStream::connect_timeout(
        &([127, 0, 0, 1], crate::profile::api_port()).into(),
        Duration::from_millis(500),
    ) else {
        return false;
    };
    let _ = s.set_read_timeout(Some(Duration::from_secs(2)));
    let req = format!(
        "POST /v1/show HTTP/1.1\r\nHost: 127.0.0.1:{}\r\nX-FocusTrack: 1\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",
        crate::profile::api_port()
    );
    if s.write_all(req.as_bytes()).is_err() {
        return false;
    }
    let mut out = String::new();
    let _ = s.read_to_string(&mut out);
    out.starts_with("HTTP/1.1 200")
}

/// On start-up without administrator rights while administrator mode is on:
/// hand over to the administrator copy instead of running a weaker second one.
/// Returns true if this process should exit. If the administrator copy doesn't
/// come up (an old task Windows holds back on battery, or the task fails), this
/// copy keeps running so tracking and most blocking still work.
pub fn hand_over_if_needed() -> bool {
    if platform::is_elevated() || !task_installed() {
        return false;
    }
    if ask_running_copy_to_show() {
        return true;
    }
    // An old task on battery would only be queued until the charger is plugged in.
    if !(task_outdated() && platform::on_battery()) {
        let _ = hidden(Command::new("schtasks").args(["/Run", "/TN", TASK])).status();
        // Show its window once it's up (it starts minimised).
        for _ in 0..20 {
            std::thread::sleep(Duration::from_millis(500));
            if ask_running_copy_to_show() {
                return true;
            }
        }
    }
    HELD_BACK.store(true, Ordering::SeqCst);
    false
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn task_keeps_running_on_battery_and_quotes_paths() {
        let xml = task_xml(
            r"C:\Users\A&B\FocusTrack\focustrack.exe",
            Some(r"PC\A&B"),
            true,
        );
        for want in [
            "<DisallowStartIfOnBatteries>false",
            "<StopIfGoingOnBatteries>false",
            "<ExecutionTimeLimit>PT0S",
            "<Priority>5",
            "<RunLevel>HighestAvailable",
            r#"<Command>"C:\Users\A&amp;B\FocusTrack\focustrack.exe"</Command>"#,
            r"<UserId>PC\A&amp;B</UserId>",
            MARKER,
        ] {
            assert!(xml.contains(want), "missing {want}");
        }
        assert_eq!(
            create_args(std::path::Path::new(r"C:\Temp dir\t.xml")),
            r#"/Create /TN FocusTrack /XML "C:\Temp dir\t.xml" /F"#
        );
    }

    /// Registers the task definition with Windows for real (without
    /// administrator rights, never runs: trigger disabled), checks what Windows
    /// stored, and removes it. `cargo test -- --ignored task_scheduler`.
    #[test]
    #[ignore]
    fn task_scheduler_accepts_the_definition() {
        let name = "FocusTrackTaskTest";
        let xml = task_xml(r"C:\Program Files\X\x.exe", this_user().as_deref(), false)
            .replace("<Enabled>true</Enabled>", "<Enabled>false</Enabled>");
        let file = write_task_file(&xml).unwrap();
        let ok = Command::new("schtasks")
            .args([
                "/Create",
                "/TN",
                name,
                "/XML",
                &file.to_string_lossy(),
                "/F",
            ])
            .output()
            .unwrap();
        let _ = std::fs::remove_file(&file);
        assert!(
            ok.status.success(),
            "{}",
            String::from_utf8_lossy(&ok.stderr)
        );
        let def = Command::new("schtasks")
            .args(["/Query", "/TN", name, "/XML"])
            .output()
            .unwrap();
        let _ = Command::new("schtasks")
            .args(["/Delete", "/TN", name, "/F"])
            .output();
        let def = String::from_utf8_lossy(&def.stdout);
        println!("{def}");
        for want in [
            "<DisallowStartIfOnBatteries>false",
            "<StopIfGoingOnBatteries>false",
            "<ExecutionTimeLimit>PT0S",
            MARKER,
        ] {
            assert!(def.contains(want), "Windows didn't keep {want}");
        }
    }
}
