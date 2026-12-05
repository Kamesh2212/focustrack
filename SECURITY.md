# Security Policy

## Reporting a vulnerability

Please **don't open a public issue**. Use GitHub's private reporting:
**Security → Report a vulnerability** on this repository. Include steps to reproduce and the version
affected. We aim to reply within a week and will credit you in the release notes unless you'd rather not.

## Supported versions

| Version | Supported |
|---|---|
| 1.3.x | ✅ |
| 1.2.x (pre-releases) | ❌ update to 1.3 |
| 1.1.x | ✅ |
| 1.0.x | ❌ update to 1.3 |

## Security model

FocusTrack is a local, offline-first app.

- **Data at rest:** a SQLite database in `%APPDATA%\com.focustrack.app\`, readable by your Windows user
  account. It is not encrypted.
- **Network:** no telemetry. The only listener is the extension API on `127.0.0.1:17865`. Without an
  account FocusTrack never connects to the internet.
- **Multi-device sync (optional):** off until you sign in. Devices encrypt every record on the
  device (XChaCha20-Poly1305) with an account key that the server never sees; your password unlocks that key
  on each device (Argon2id) and is never sent. The server stores ciphertext plus the metadata it needs:
  record IDs, kinds, which device wrote them, the calendar day, and your email. Device sign-in secrets are
  kept with Windows DPAPI (on Android, in the app's private storage, excluded from backups and phone-to-phone
  transfers; the Android Keystore is planned). Devices refuse weak key-derivation settings from a server, so a
  malicious server can't make your password cheap to guess. Sync uses https, except to this computer or your home network (a self-hosted
  server). Design: [docs/SYNC-DESIGN.md](docs/SYNC-DESIGN.md).
- **Your synced data** (Settings → Account & Sync): export it (decrypted JSON), set how long the server keeps
  history, delete history (all, before a date, or one device's) from the server and every device, or delete
  the account and everything in it.
- **Extension API:** accepts requests only from browser-extension origins with an `X-FocusTrack` header and a
  local `Host`, so ordinary websites can't use it (including through DNS rebinding). Each browser pairs once
  with a 6-digit code shown in Settings (valid 5 minutes, 5 tries) and then sends a random token with every
  request; FocusTrack stores only a SHA-256 hash of each token. Paired browsers can be removed in Settings.
- **LeetCode results (optional):** the extension asks for access to leetcode.com only when you turn this on. After you
  press Submit it reads the result ("Accepted") and sends it with the problem's name to FocusTrack on this computer;
  never your code, account or the problem's text.
- **What's collected:** foreground app, active website domain (with the extension), timings and idle state.
  Never keystrokes, screenshots, window titles, full URLs or page content. Private windows aren't reported.
- **Blocking** closes apps with `WM_CLOSE` and then `TerminateProcess`; it never touches Windows components,
  Explorer, Task Manager, terminals or FocusTrack. With Administrator mode, blocked sites are also written to a
  marked section of the hosts file, which is cleared when FocusTrack stops or is uninstalled.
- **App window:** a Content-Security-Policy allows only FocusTrack's own scripts; the window loads nothing
  from the internet (sync and updates run in the Rust side).
- **Updates:** FocusTrack installs an update only if it's signed with FocusTrack's release key (minisign;
  the public key is built into the app). The update information comes from the newest GitHub release over
  https.
- **Android:** app blocking uses an accessibility service that only reads which app is in front (never screen
  content); website blocking is a local VPN that handles DNS look-ups only. Optionally (granted over USB), the
  app may hold `WRITE_SECURE_SETTINGS` to restart its own blocker; it only ever changes its own entry.

## Known limitations (1.4.0)

- A program already running as you can still read FocusTrack's database directly, or the pairing code off
  the screen; pairing protects against other browser extensions and casual local access, not malware.
- On a shared PC, only the first signed-in user's FocusTrack can use the extension port.
- Installers are not code-signed with a certificate, so Windows SmartScreen warns on first install; verify
  downloads against `SHA256SUMS.txt`. Updates installed from inside the app are signature-checked.
- The local database isn't encrypted at rest (#19).
- Sync accounts aren't email-verified, and refresh tokens last until a device is removed. Full review:
  [docs/SECURITY-REVIEW-1.4.md](docs/SECURITY-REVIEW-1.4.md).
