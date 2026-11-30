# FocusTrack security review before inviting other sync users

Date: 2026-11-30 · Scope: sync server, sync protocol and encryption, desktop app, local extension API,
browser extension, Android app, update and deployment configuration. Method: code review of every
network-facing path, the tests listed below, and `cargo audit` / `npm audit`.

## Fixed in this release

| # | Severity | Finding | Fix |
|---|---|---|---|
| S1 | High | **Weak key-derivation settings from a server were accepted.** At sign-in, devices used whatever Argon2 settings the server sent. A malicious or hacked server could send very cheap settings, receive the resulting auth key, and brute-force the password from it quickly; the password unwraps the account key, so end-to-end encryption would be lost. | Devices refuse settings below OWASP's Argon2id minimum (19 MiB, 2 passes) for sign-in, password change and account deletion, and a password change never keeps settings weaker than today's standard. Cheap settings are only possible in test builds (`weak-kdf-for-tests`, a dev-dependency feature). |
| S2 | High | **Any extension or local program could use the local API** (read today's usage, send fake activity, add notes, tick goals). | Pairing (#16): each browser pairs once with a 6-digit code from Settings (5 minutes, 5 tries) and then sends a 256-bit token; only SHA-256 hashes are stored. |
| S3 | Medium | **Account discovery.** For unknown emails the server returned a fake salt made of hex characters, easy to tell apart from a real random salt, and the endpoint had no rate limit. | Fake salts are now raw hash bytes (same shape as real ones), and `/v1/auth/params` shares the per-IP sign-in rate limit. |
| S4 | Medium | **Android backups carried the sync keys.** Android's cloud backup and phone-to-phone transfer copied the app's files, including the sync refresh token and account key, and cloned the device's sync identity onto the new phone. | `allowBackup="false"` and data-extraction rules that exclude everything. A new phone signs in and gets synced data back. |
| S5 | Low | **Account lock only applied to sign-in.** After five wrong passwords, password change and account deletion (from a signed-in device) still accepted guesses. | The lock applies to every password check. |
| S6 | Low | `url` 2.5.8 (RUSTSEC-2026-0592) in the server's test client. | Updated to 2.5.9. Not in the shipped server binary. |

Tests: `unknown_emails_get_a_salt_that_looks_real`, the lock test now covers password change,
`devices_refuse_weak_settings_from_a_server`, the pairing tests in `pairing.rs` and `browser.rs`, and a
manual run of the real extension code (`usage.js`) against a test copy of the app.

## Checked, no change needed

- **Encryption:** XChaCha20-Poly1305 with random 24-byte nonces; each payload is bound to its record ID, kind,
  device, day, version, clock and deleted flag, so the server can't move or replay payloads between records.
  Keys are zeroised on drop.
- **Server auth:** access tokens (15 minutes) and refresh tokens are 256-bit random values stored as SHA-256
  hashes and compared in constant time. Removing a device revokes its tokens immediately. A device can only
  write records stamped with its own ID, and only shared kinds (limits, goals, profiles) can be edited by
  other devices of the same account.
- **Server limits:** 4 MB request bodies, batch size limit, per-account storage quota, account cap, sign-up
  and sign-in rate limits per IP (the client IP comes from Caddy's `X-Forwarded-For`, rightmost entry).
- **Deployment:** the sync container publishes no ports; only Caddy (HTTPS) reaches it. It runs as a
  non-root user.
- **Desktop:** the app window has a strict Content-Security-Policy and only core, notification and two window
  permissions; `open_url` only opens http(s) links. Sync secrets are encrypted with Windows DPAPI. Synced
  limits and groups are validated again when applied, and hosts-file entries only accept plain domain names.
- **Updates:** installed only when signed with the release key (minisign); the manifest comes over HTTPS.
- **Extension:** no `innerHTML`, no web-accessible resources, host access only to `127.0.0.1:17865`.
- **Android:** the released APK is a release build (not debuggable, no cleartext traffic); the only exported
  service is the accessibility service, which requires the system's bind permission.
- **Dependencies:** `npm audit`: 0 vulnerabilities. `cargo audit`: 0 vulnerabilities (app, server, sync
  crate); the remaining warnings are unmaintained or unsound notices in Linux-only GTK crates.

## Remaining risks before inviting others

1. **Redeploy the sync server** with these fixes (S3, S5). Devices from this release refuse weak settings
   (S1) whatever the server runs.
2. **Email addresses aren't verified.** Anyone can create an account with someone else's email address. The
   server never sends email, so this only blocks that address from signing up. Verification by a one-time code
   would fix it and needs an email service.
3. **Locking out a known email.** Someone who knows your email can keep new sign-ins locked by trying wrong
   passwords (up to an hour at a time). Devices already signed in keep syncing.
4. **Refresh tokens don't expire or rotate.** A device stays signed in until it's removed in Settings →
   Devices. Changing the password doesn't sign other devices out, and the account key stays the same (it's
   only re-wrapped), so remove a lost device rather than relying on a password change.
5. **Android keeps the sync keys in the app's private files**, not the Android Keystore (planned).
6. **The local database isn't encrypted** (#19), and a program already running as you can read it, or the
   pairing code on screen.
7. **Windows installers aren't code-signed** (#92).
8. **Shared-Caddy deployments:** other containers on that Docker network can reach the sync server directly
   and spoof `X-Forwarded-For`, which only affects rate limits.
