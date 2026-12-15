# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org).

## [Unreleased]

## [2.1.4] - 2026-12-15

### Fixed
- **Android launcher icon**: the rings now sit inside the visible part of the icon instead of filling the whole tile (#158).
- **App blocking after an update**: Android stops the blocker when FocusTrack is updated. FocusTrack now brings it back by itself after an update or a restart, or says so at once if it cannot. It never turns blocking on if you had it off.
- **Windows taskbar and tray icon**: they still showed the old logo in 2.1.1 because a cached build reused the old embedded icon. The build now redoes it whenever an icon changes (#158).

## [2.1.3] - 2026-12-15

### Changed
- **Insights filters on phones**: Overview, Apps & sites, Timeline and Devices now show one row of dropdown chips (period, devices, and what to show) instead of stacked chip rows, so the content starts higher. On Timeline, Export CSV is an icon button and the category filter sits inside the name field (#160).

## [2.1.1] - 2026-12-15

### Changed
- **New logo**: the Focus rings logo replaces the old one in the Windows and Android app icons, the Android themed icon and notification icon, the app header and rail, the browser extension and its blocked page (#158).

## [2.1.0] - 2026-12-15

### Added
- **Update in one tap on Android** (#156): FocusTrack downloads the new version itself, checks it is signed by the same
  key, and opens Android's installer. The browser link stays as a fallback.
- **Stay running** (#155): a setup card for Autostart and battery settings, and FocusTrack can stay out of Recents while
  app blocking is on (on by default).

### Changed
- **New Android interface** (#134): the phone app has the redesign, with the Windows pages and features.

## [2.0.0] - 2026-12-08

### Changed
- **New Windows interface**: a redesigned window with one navigation rail and a consistent look. Every page was
  rebuilt: **Today** (start a session, see today's numbers), **Notes** with to-dos (#116), **Insights** (#117),
  **Apps & sites** (#118), **Timeline** (#119), **Devices** (#120), **Guardrails** (#121, with one place for focus,
  limits and automatic rules), **Progress** (#123) and **Settings** in groups with search (#124). Limit and profile
  editors open in dialogs (#122). The Ctrl+K palette and the update banner match the new design (#111).
- **Pop-ups match the new design** (#125): the floating mini timer (one timer at a time), pause before distractions,
  the quit dialog (with "Hide to the tray"), the sign-in window and the interruption notice.
- **Browser extension blocked page** (#125): restyled, with a working **+15 min** button to extend a limit.

### Fixed
- **One scroll bar** (#129): only the main area scrolls, not the whole window.

## [1.4.0] - 2026-12-05

### Added
- **Study subjects and tasks** (#101, #102): subjects with a colour, icon and weekly goal; tasks with deadlines and
  notes that you can pick when you start studying. Subject names you already used appear by themselves, and renaming
  a subject keeps its history. They sync to your other devices.
- **LeetCode challenges** (#107, computers only): a timed challenge from a list of about 1,900 problems (and any you
  add), by difficulty and topic or at random with few repeats. The time counts as study. FocusTrack never contacts
  LeetCode: problems open in your browser.
- **Verified LeetCode results** (#108): if you allow the extension on leetcode.com, it reads whether LeetCode accepted
  your submission, after you press Submit, and nothing else.
- **Solve to unlock** (computers only, off by default): opening something Focus first blocks gives you a LeetCode
  problem; solving it within 20 minutes opens that app or site for 10 minutes, a few times a day.
- **Timers in Windows' media card** (computers): sessions and their breaks, LeetCode challenges, apps opened by
  solving and Focus first count down live in the card music players use. Pause there pauses the session; next and
  previous switch timers. It can be turned off in Settings.
- **Study time added by hand** (#104): for a book or a class. Time that was tracked already never counts twice.
- **Pause and resume** focus and study sessions (#103), also from the floating timer (#105). Paused time doesn't
  count and blocking stays on; strict sessions, breaks and sessions on several devices can't be paused.
- **Study page in tabs** (Study, Tasks, Subjects, Time, Notes) with a study streak and the last 14 days.
- **App groups** (#6): one limit for several apps and websites together (for example "Social": Instagram, Reddit
  and x.com). Usage of all members counts toward the limit, and all of them are blocked when it runs out, on every
  device that syncs.
- **Quitting during focus takes a deliberate step** (#10): quitting FocusTrack from the tray during a focus
  session, or while Focus first is blocking, asks first (strict sessions wait out a countdown and need a typed
  phrase). Quitting, and FocusTrack being closed some other way, is listed under Interruptions in Focus Mode.
- **Progress** (#34): a page (Profile → Achievements) with streaks (days with a focus session, days within your limits), achievements
  (such as "Gaming down 50%" or a week of focus) and a weekly review that compares the week with the one before.
  Set a goal for the week (distracting time under a number of hours); a notification on Sunday evening sums up
  the week.
- **Focus first on some devices only**: choose which of your devices it applies on (for example only the
  phone), instead of always all of them. Taking a device off while it's blocking takes "I want to give up".
- **Pause before distractions** (#32): opening an app or website in a distracting category first shows a short
  breathing pause ("Do you really want to open it?"), on Windows, in the browser and on Android. Off by default
  (Settings → Focus & blocking).
- **Urges** (#32): Reports counts each time you reach for something blocked or paused, and whether you let it go.
- **Schedules** (#31): block with a profile at set times, such as Bedtime 22:30–07:00 every night or School
  08:00–15:00 on weekdays (Settings → Focus & blocking). They sync to your other devices, including the phone; changing
  one while it's blocking takes "I want to stop".
- **Limits by weekday and weekly budgets** (#31): a limit can differ on some days (none on school days, more at
  the weekend), or be a budget for the whole week, Monday to Sunday. Both sync to your other devices.
- **Weekdays and weekends, month by month** (#30): Reports shows your average day for each day of the week
  (weekends highlighted) and for each of the last 12 months.

### Changed
- **Today is for doing** (#96): start a focus or study session in two taps, see today's numbers and your goals. The
  customisable dashboard is now Analytics → Overview.
- **Simpler navigation** (#95): Productivity (Today, Focus, Study, Notes), Analytics (Overview, Reports, Applications, Websites)
  and Profile (History, Achievements, Settings). Blocking profiles, Focus first, schedules, the pause and usage limits
  are under Settings. On phones the destinations are in a bar at the bottom, instead of the slide-in menu.
- **Focus first** now asks for "I want to give up" instead of "I want to stop".
- **Pair the browser extension once** (#16): FocusTrack now only answers browsers that paired with a code, so
  other extensions and programs on the computer can't read your usage or send fake activity. After updating,
  update the extension too (reload it from the `extension` folder), then open Settings → Website tracking →
  Pair a browser and type the code into the extension. Until then the extension shows "Not paired" and websites
  aren't tracked or blocked by it (Administrator-mode blocking keeps working).

### Security
- Devices refuse weak password-protection settings from a sync server, so a malicious server can't make your
  password quick to guess. Changing your password also upgrades older, cheaper settings.
- The sync server no longer gives away which emails have accounts, and the lock after repeated wrong passwords
  also covers password changes and account deletion (server update).
- Android: FocusTrack's data, including the sync keys, is no longer included in phone backups or copied to a new
  phone; sign in on the new phone instead.
- Review notes: [docs/SECURITY-REVIEW-1.4.md](docs/SECURITY-REVIEW-1.4.md).

### Fixed
- On the phone, focus sessions, schedules and Focus first now also block well-known apps in the profile's
  categories (Snapchat, Instagram, Netflix…) that hadn't been opened since FocusTrack was installed.
- Chart tooltips no longer stay on screen after a tap on touch screens.
- Clearer message when a device was signed out because it was removed or the account was deleted.
- Exported files now include the time in their names, so two exports on one day don't overwrite each other.

## [1.3.0] - 2026-11-30

**Multi-device.** One account for your Windows PCs and Android phone, end-to-end encrypted. This is the first
full release since 1.1.0 and includes everything from the 1.2.x pre-releases.

### Added
- **Multi-device sync** (Settings → Account & Sync): sign in on each device to combine your screen time. Sync is
  optional and end-to-end encrypted: devices encrypt every record before upload, and your password never leaves
  your devices. Works offline and catches up later.
- **All Devices dashboard and reports**: combined and per-device screen time, "unique" time (two devices at once
  counted once), filters for all devices, computers, phones or one device, per-device bars, and a device
  comparison.
- **The same app or website across devices** is recognised as one (Firefox on Windows and Android, YouTube the
  site and the app).
- **Cross-device limits, focus and goals**: a limit can count usage on all your devices; a focus session can run
  on several devices at once; goals count every device and notify once.
- **Device management**: rename devices, pause tracking or sync on another device, remove a device, delete its
  data.
- **Your synced data**: export it (decrypted), choose how long the server keeps history, delete history or the
  whole account.
- **Android app**: screen time (also in the background), app blocking, and website blocking in every browser
  and app through a local DNS filter (no other traffic goes through it). A "focus is on" notification shows the
  countdown and a motivational quote. On Xiaomi phones the app explains how to keep blocking running, and warns
  if Android stops it.
- **Focus first**: every day, distracting apps and websites stay blocked until you've done your productive time
  (on any of your devices); loosening or skipping it takes "I want to stop".
- **Block websites in every browser** with Administrator mode (the hosts file), private windows and browsers
  without the extension included.
- **Updates in the app** (#20): FocusTrack checks for new versions twice a day and installs them in one click
  (Settings → Updates). Only updates signed with FocusTrack's release key are installed. Phones are offered the
  new APK.
- **Motivational quotes** on the block screen and with blocked-app notifications (can be turned off).
- **Sync server** (`focustrack-server`) to run on your own computer or server; see docs/DEPLOY.md.

### Changed
- **Security**: the app window has a Content-Security-Policy (#18): only FocusTrack's own code runs in it and it
  loads nothing from the internet.
- The menu says "Synced, end-to-end encrypted" when sync is on, instead of "All data stays on this PC".
- Phones: pages fit the screen without sideways scrolling; tables stack each item's details.

### Fixed
- **FocusTrack sometimes didn't start at sign-in** with Administrator mode on (its start-up task didn't run on
  battery, stopped when unplugged and ended after 3 days). Fixed, and an old task is replaced automatically or
  with one click (Settings → Administrator mode → Repair). If the administrator copy can't start, FocusTrack now
  runs without administrator rights instead of not at all.
- **Crash log**: an unexpected error is written to `crash.log` in the data folder before FocusTrack closes.
- **Phone app blocking** didn't work on Xiaomi phones, and could stop silently when Android closed FocusTrack.
- Apps typed into a blocking profile are blocked even if FocusTrack hasn't seen them yet.
- A device's version in the device list updates after an upgrade.
- Deleting a note asks first; renaming an app works on touch screens; clearer "vs yesterday" wording and insight
  icons; Android's permission screens aren't counted as app use.

### Upgrading
- **From 1.1 or a 1.2 pre-release**: install `FocusTrack_1.3.0_x64-setup.exe` over the old version (quit
  FocusTrack from the tray icon first). Your data stays. From 1.3.0 on, updates install from inside the app.
- **With Administrator mode on**: if Settings → Administrator mode says "needs a repair", choose Repair once.
- **Android**: install the APK over the old one; check Settings → App blocking afterwards.
- **Sync server**: if you run your own, update it to this version (it accepts the new shared settings).

## [1.2.3] - 2026-11-30

Pre-release for testing; everything in 1.2.2, plus:

### Added
- **Focus first** (Focus Mode): every day, distracting apps and websites stay blocked until you've done a set
  amount of productive work (time in productive categories, on any of your devices); then the rest of the day is
  yours. Choose the time (30 minutes to 6 hours), the blocking profile and weekdays only. A morning reminder says
  how much is left, the dashboard shows the progress, and the phone blocks too. Turning it off, loosening it or
  skipping a day takes "I want to stop". The setting syncs to all devices (new `setting` record; the sync server
  must be updated to accept it). Database schema v12.
- **Block websites in every browser** (#9): with Administrator mode on, blocked sites (limits reached, focus
  sessions, Focus first) are also listed in Windows' hosts file, so they can't open in any browser, private
  windows and browsers without the extension included; removed when nothing is blocked or FocusTrack stops.
  Without Administrator mode, a browser without the extension is closed while a focus session blocks sites.
  Settings shows which running browsers lack the extension and has a switch for it. When a site gets blocked,
  FocusTrack also ends open connections to it, so a tab already showing it stops working within about a minute.
- **Website blocking on the phone** (#84): Settings → Website blocking on this phone. A VPN that only handles
  DNS look-ups answers "no such site" for sites a focus session, Focus first or a used-up limit blocks, in every
  browser and app; everything else is looked up as usual and no other traffic goes through it. Android asks once
  to allow the VPN; it restarts with the blocker. When Android greys out the blocking switch (APK installs), the
  card explains "Allow restricted settings" with a button to App info.
- **"Focus is on" notification on the phone**: while a focus session or Focus first blocks things, a silent
  notification shows the session with a live countdown and a motivational quote that changes every 10 minutes
  (Focus first: its progress and a quote). It stays until the session ends (swiped away, it comes straight back)
  and replaces the "Focus session started" notification; tapping it opens FocusTrack. Android 13+ asks once for
  permission to show notifications.
- **Phone navigation** (#78, #79, #80): the menu button is on the left and the FocusTrack logo opens the
  dashboard; swipe right from the left part of the screen to open the menu, left to close it; tapping the
  "Focusing" or Focus first banner on the dashboard opens Focus Mode.
- Dashboard and Reports: an app or website used on several devices shows how much time each device had: its
  bar is split by device (one colour per device) with the time per device under it (#63).
- **Crash log**: if FocusTrack hits an unexpected error, what went wrong and where is written to `crash.log` in its
  data folder (`%APPDATA%\com.focustrack.app`) before it closes, so crashes can be traced.

### Fixed
- **FocusTrack sometimes didn't start at sign-in** with Administrator mode on. Its start-up task used Windows'
  defaults: it didn't start on battery, was stopped when the charger was unplugged, was ended after 3 days and ran
  at below-normal priority. The task is now created without those limits, and the administrator copy replaces an
  older task by itself. If the administrator copy can't start, FocusTrack runs without administrator rights
  instead of not at all, and Settings → Administrator mode offers **Repair** (one Windows permission prompt).
- Apps typed into a blocking profile (e.g. discord.exe) are blocked even if FocusTrack hasn't seen them yet,
  such as a game installed later or a portable app; before, they were silently skipped.
- Reports no longer scrolls sideways in a medium-sized window (the activity heatmap scrolls inside its card).
- Development test profiles (`FOCUSTRACK_PROFILE`) can no longer change Windows' start-up entries or the
  administrator task.

## [1.2.2] - 2026-11-24

Pre-release for testing; everything in 1.2.1, plus:

### Fixed
- With Administrator mode on, opening FocusTrack from the Start menu or a shortcut did nothing: the normal copy
  and the administrator copy each thought the other was FocusTrack and both quit. The hand-over now happens first.

## [1.2.1] - 2026-11-24

Pre-release for testing. Multi-device sync and the Android app are **previews**. Sync now uses FocusTrack's
hosted server (https://sync.140-238-91-202.sslip.io) by default; see [docs/SYNC-SETUP.md](docs/SYNC-SETUP.md).
**Before installing**, back up your data (close FocusTrack and copy its data folder, shown in Settings): the database
is upgraded to a new version on first start. Devices signed in to a server on your PC need to sign out and sign
in again to use the hosted server.

### Added
- **Hosted sync server**: the apps now sync through FocusTrack's server at https://sync.140-238-91-202.sslip.io
  by default (you can still enter your own). Deployed with Docker and Caddy (HTTPS), with daily backups; see
  [docs/DEPLOY.md](docs/DEPLOY.md).
- Sync server: per-account storage quota (`FT_SYNC_QUOTA_MB`, default 500), a cap on accounts
  (`FT_SYNC_MAX_ACCOUNTS`, default 1000), rate limits also on token refresh, password change and account
  deletion, and `focustrack-server backup <file>`.
- **Your synced data** (Settings → Account & Sync, #67): export everything in your account as decrypted JSON;
  choose how long the server keeps history (30 days to 2 years, or forever); delete synced history (everything
  or older than a period) from the server and all your devices; delete one device's history; delete the
  account (asks for your password).
- Sync server: retention periods, applied hourly, and an export option to download your own records.
- **Device management** (#66): each device shows whether it's online, when it last synced, its last activity,
  whether tracking is paused and any sync problem. Pause or resume tracking on another device, or turn its sync
  off, from this one; it applies at that device's next sync. Database schema v7.
- **Limits across devices** (#70): a limit can count usage on all your synced devices instead of just this
  one; a website limit then also counts the site's phone app (youtube.com counts the YouTube app). The limits
  list shows how much came from other devices. Other devices' time arrives when they sync, so blocking can lag
  by a few minutes. Database schema v8.
- **Blocking profiles and categories sync** (#62): profiles you create, edit or delete, and the category you
  pick for an app or website, now sync to all your devices. If two devices edit the same profile while
  offline, the later edit wins; two new profiles with the same name are both kept. Database schema v9.
- **Focus sessions across devices** (#71): when starting a focus or study session, choose to run it on this
  device, all your devices, or ones you pick. The other devices join at their next sync (devices sync every
  15 seconds while such a session runs), show the same timer and apply the same blocking profile. Ending it on
  any device, following the profile's rules, ends it everywhere. The session is recorded once, on the device
  that started it. Database schema v10.
- **Goals across devices** (#72): goal progress counts every synced device, and with more than one device
  each goal shows how much came from each. "Goal achieved", "goal missed" and the evening reminder appear on
  one device only. Changing a goal lets it notify again. Database schema v11.
- **App blocking on Android** (#69): limits and focus sessions now block apps on the phone, with FocusTrack's
  block screen and "+15 min" like on a computer, also while FocusTrack is closed. It uses an accessibility
  service that only learns which app is open; FocusTrack explains this and asks before you turn it on
  (Settings → App blocking on this phone). The phone app, emergency calls and Settings are never blocked.
- **The same app across devices** (#63): with several devices, Chrome on your computers and Chrome on your
  phone add up to one Chrome total (about 25 common apps are matched across Windows, Android and iOS; others
  stay per platform). Applications and Websites get the device filter and show each device's part.
- **Compare devices** (#65): Reports shows your devices side by side: total, daily average, weekdays vs
  weekends, productive vs distracting time and what each is mostly used for, plus computers vs phones and
  the most-used device. Select one for its full report.
- **Motivational quotes** (#49, #50): the blocked-website page shows a short quote from history about focus,
  hard work, patience or not giving up, and blocked-app notifications add one when it fits. Never the same one
  twice in a row; turn them off under Settings → Show motivational quotes. The first 25 quotes, each with a
  checked source, are in `quotes/quotes.json` (built into the app; the extension gets its quote from the app).

### Security
- Sync server: behind a proxy, rate limits use the address the proxy saw, not one the client could make up.

## [1.2.0] - 2026-11-19

Pre-release for testing. Multi-device sync and the Android app are **previews**: sync needs a FocusTrack sync
server that you run yourself (see [docs/SYNC-SETUP.md](docs/SYNC-SETUP.md)).

### Added
- **Multi-device sync (preview)**: sign in under Settings → Account & Sync to combine screen time from all your
  devices. End-to-end encrypted: devices encrypt everything before upload and the server can't read it. Create an
  account (you get a recovery key), sign in on your other devices, rename or remove devices, sign out.
- **All Devices dashboard and reports**: filter by all devices, computers, phones or one device; combined and
  *unique* screen time (time on two devices at once counted once); time per device and how recent its data is.
- **Android app (preview)**: screen time from Android's Usage access, imported in the app and in the background
  about every 15 minutes, synced with your computers; phone-friendly layout. No app blocking on Android yet.
- **FocusTrack sync server** (`focustrack-server`) to run on your own computer or server.


### Fixed
- Focus and study sessions survive a crash, restart or quitting FocusTrack: the session and its blocking pick up
  where they left off, and a round that ended while FocusTrack wasn't running keeps only the time it saw (#12).
- Changing the system clock no longer resets daily limits: until the real day ends, limits keep counting today's
  usage. Clock changes are recorded. Sleep, time sync, daylight saving and time-zone changes aren't affected (#11).
- Blocked apps showing a "Save changes?" dialog are never force-closed: FocusTrack waits for you to answer it,
  then asks the app to close again (#13).
- The productivity summary, reports and insights count browser time by website category, so YouTube is
  Entertainment and GitHub is Development instead of both being neutral (#14).
- Two different programs with the same file name (two `javaw.exe` or `launcher.exe` from different folders) are
  no longer merged when you switch between them.
- "Warn me at" now also warns for limits set to *Block at the limit*, before the app or site is blocked.
- Deleting data older than N days also removes that period's limit extensions and goal check-offs.
- Notes are no longer re-saved (and moved to the top) just by opening and leaving them, and a note deleted
  while an edit was pending isn't saved again.

### Changed
- Database schema v6 (records get IDs and device tags for sync); upgrades automatically.
- Reorder dashboard sections and side-panel widgets by drag and drop instead of one step at a time with
  arrows. The drag handle also moves an item with the arrow keys.

## [1.1.0] - 2026-11-18

### Added
- **Focus music**: built-in rain, ocean, brown, pink and white noise generated live, with volume, auto-play with
  sessions, pause during breaks, and a link to your own playlist.
- **Pop-up focus timer**: a small always-on-top window with time left, goal, what's blocked and music controls
  while a focus or study session runs; a notification when a session starts.
- **Administrator mode** (Settings): lets FocusTrack block games that run as administrator, such as Genshin
  Impact, after one Windows permission prompt.

### Fixed
- Watching videos and playing games no longer counts as idle: the app in front playing sound counts as
  activity (#1), and Xbox-compatible controller input counts as input (#3).
- Pausing tracking no longer bypasses limits: apps and websites with a limit keep counting and stay blocked (#4).
- Apps are recognised by identity, not just exe name (#5): programs sharing a name (`javaw.exe`,
  `launcher.exe`) are kept apart, a launcher's limit or block covers the games it installs (HoYoPlay →
  Genshin Impact), and renamed copies of limited apps are still caught.
- Games are categorised as Gaming by install folder (Steam, Epic, HoYoPlay, Riot, Battle.net…) and name, so
  Study Mode and Work Mode block them.
- Website limits include subdomains (`m.youtube.com` counts toward `youtube.com`) (#8).
- The browser extension connects reliably in Firefox and no longer reports "app not running" in Chrome or
  Brave because of blocked-tab redirects (#39).

### Changed
- Database schema v5 (applications keyed by identity); upgrades automatically.

## [1.0.0] - 2026-11-18

First public release.

### Added
- Automatic tracking of the foreground app, with idle, lock, sleep and midnight handling.
- Browser extension (Chrome, Edge, Brave, Opera, Vivaldi; Firefox) reporting the active tab's domain, with a
  customisable side panel and popup. Your browser's own new tab page stays untouched.
- Customisable dashboard: screen time, goals and to-dos, focus session, app and website usage, productivity,
  limits, quick note, insights, charts.
- Reports with daily/weekly/monthly ranges, categories, productivity, heatmap; history with CSV export.
- Usage limits for apps and websites: notify only, warn then block, or block, with daily "+15 min" extensions.
- App blocking that closes apps gracefully, then force-closes; never touches Windows components.
- Focus Mode and Study Mode with Pomodoro/custom sessions, blocking profiles (block or allow-only), a preview
  of what will be blocked, and early-end rules.
- Daily goals (measured and custom to-dos) with reminders.
- Notes with notebooks and autosave; study resources.
- Rule-based insights, focus streaks, Windows notifications, break reminders.
- Light/dark themes, start with Windows, system tray, single instance.

### Security
- Upgraded bundled SQLite (`rusqlite` 0.43 / `libsqlite3-sys` 0.40) for RUSTSEC-2026-0459.

### Known issues
- See [docs/AUDIT-1.0.0.md](docs/AUDIT-1.0.0.md) and the issue tracker.

[2.1.0]: https://github.com/Kamesh2212/focustrack/releases/tag/v2.1.0
[2.0.0]: https://github.com/Kamesh2212/focustrack/releases/tag/v2.0.0
[1.4.0]: https://github.com/Kamesh2212/focustrack/releases/tag/v1.4.0
[1.3.0]: https://github.com/Kamesh2212/focustrack/releases/tag/v1.3.0
[1.2.3]: https://github.com/Kamesh2212/focustrack/releases/tag/v1.2.3
[1.2.2]: https://github.com/Kamesh2212/focustrack/releases/tag/v1.2.2
[1.2.1]: https://github.com/Kamesh2212/focustrack/releases/tag/v1.2.1
[1.2.0]: https://github.com/Kamesh2212/focustrack/releases/tag/v1.2.0
[1.1.0]: https://github.com/Kamesh2212/focustrack/releases/tag/v1.1.0
[1.0.0]: https://github.com/Kamesh2212/focustrack/releases/tag/v1.0.0
