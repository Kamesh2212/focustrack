// Sample data so the UI can be developed in a normal browser (`npm run dev`)
// without the Rust backend. Never used inside the desktop app.

import type { UnlockStatus, Challenge, StudyData, StudySubject, StudyTask, StudyEntry, ProgressData, PauseConfig, ScheduleStatus, Schedule,
  AppUsage,
  Category,
  CategoryUsage,
  Dashboard,
  DayTotal,
  Report,
  SessionRow,
  Settings,
  SiteUsage,
  LimitStatus,
  BrowserStatus,
  FocusFirstConfig,
  FocusFirstStatus,
  FocusPlan,
  FocusStatus,
  GoalStatus,
  InstalledApp,
  BlockPreview,
  Note,
  Profile,
  Resource,
  SyncStatus,
  DeviceTotal,
} from "./types";
import { addDays, today } from "./format";
import { STOP_PHRASE, typedPhrase } from "./phrase";

const CATEGORIES: Category[] = [
  { id: 1, name: "Productivity", color: "#6366f1", kind: "productive" },
  { id: 2, name: "Education", color: "#0ea5e9", kind: "productive" },
  { id: 3, name: "Development", color: "#10b981", kind: "productive" },
  { id: 4, name: "Communication", color: "#f59e0b", kind: "neutral" },
  { id: 5, name: "Entertainment", color: "#ef4444", kind: "distracting" },
  { id: 6, name: "Social Media", color: "#ec4899", kind: "distracting" },
  { id: 7, name: "Gaming", color: "#8b5cf6", kind: "distracting" },
  { id: 8, name: "Other", color: "#94a3b8", kind: "neutral" },
];

const APPS: [number, string, string, number, number][] = [
  // id, name, exe, categoryId, typical minutes/day
  [1, "Google Chrome", "chrome.exe", 8, 135],
  [2, "Visual Studio Code", "Code.exe", 3, 105],
  [3, "Microsoft Word", "WINWORD.EXE", 1, 55],
  [4, "Spotify", "Spotify.exe", 5, 40],
  [5, "Discord", "Discord.exe", 4, 35],
  [6, "Steam", "steam.exe", 7, 70],
  [7, "Windows Explorer", "explorer.exe", 1, 12],
  [8, "Windows Terminal", "WindowsTerminal.exe", 3, 25],
  // Phone apps that are also websites (#118): they sit on the phone only.
  [9, "YouTube", "com.google.android.youtube", 5, 25],
  [10, "Instagram", "com.instagram.android", 6, 18],
];

/** Android packages and the website each is the same service as (the backend's APP_SITES). */
const APP_SITES: { package: string; domain: string }[] = [
  { package: "com.google.android.youtube", domain: "youtube.com" },
  { package: "com.instagram.android", domain: "instagram.com" },
  { package: "com.zhiliaoapp.musically", domain: "tiktok.com" },
  { package: "com.twitter.android", domain: "x.com" },
  { package: "com.reddit.frontpage", domain: "reddit.com" },
];

const SITES: [number, string, number, number][] = [
  // id, domain, categoryId, typical minutes/day
  [1, "youtube.com", 5, 80],
  [2, "github.com", 3, 70],
  [3, "instagram.com", 6, 45],
  [4, "reddit.com", 6, 35],
  [5, "linkedin.com", 6, 25],
  [6, "stackoverflow.com", 3, 20],
  [7, "mail.google.com", 4, 15],
];

let limits: LimitStatus[] = [
  { id: 1, targetType: "website", targetId: 1, name: "youtube.com", key: "youtube.com", color: "#ef4444", dailyLimitSecs: 3600, warnPct: 80, action: "block", enabled: true, usedSecs: 3010, extraSecs: 0, overridesUsed: 0, path: "", scope: null, reach: "all", othersSecs: 1240, label: null, members: [], baseLimitSecs: 3600, daySecs: [null, null, null, null, null, 7200, 7200], period: "day" },
  { id: 2, targetType: "website", targetId: 3, name: "instagram.com", key: "instagram.com", color: "#ec4899", dailyLimitSecs: 1800, warnPct: 80, action: "notify", enabled: true, usedSecs: 1950, extraSecs: 0, overridesUsed: 0, path: "", scope: null, reach: "device", othersSecs: 0, label: "Social media", members: [{ kind: "website", key: "tiktok.com" }, { kind: "app", key: "discord.exe" }], baseLimitSecs: 1800, daySecs: [], period: "day" },
  { id: 3, targetType: "app", targetId: 6, name: "Steam", key: "launcher.exe", color: "#8b5cf6", dailyLimitSecs: 18000, warnPct: 80, action: "warn_then_block", enabled: true, usedSecs: 12600, extraSecs: 0, overridesUsed: 0, path: "C:\\Program Files\\HoYoPlay\\launcher.exe", scope: "c:\\program files\\hoyoplay\\", reach: "device", othersSecs: 0, label: null, members: [], baseLimitSecs: 18000, daySecs: [], period: "week" },
];
let nextLimitId = 4;

// The limit lock, as `limits.rs` has it: a used-up limit takes the stop phrase to open.
const locks = (l: LimitStatus) => l.enabled && l.action !== "notify" && l.usedSecs >= l.dailyLimitSecs;
function checkLock(phrase: unknown, l: LimitStatus | undefined = limits.find(locks)) {
  if (l && locks(l) && !typedPhrase(String(phrase ?? "")))
    throw new Error(`${l.label ?? l.name} is used up for now. Type "${STOP_PHRASE}" to do this anyway`);
}
/** Would saving `next` over `old` let more through? */
function loosens(old: LimitStatus, next: LimitStatus) {
  const period = next.period ?? old.period;
  const days = next.daySecs ?? old.daySecs;
  const on = (d: (number | null)[], base: number, i: number) => (old.period === "week" ? base : d[i] ?? base);
  return (
    !next.enabled ||
    next.action === "notify" ||
    (old.reach === "all" && next.reach !== "all") ||
    period !== old.period ||
    [0, 1, 2, 3, 4, 5, 6].some((i) => on(days, next.dailyLimitSecs, i) > on(old.daySecs, old.baseLimitSecs, i)) ||
    (next.members != null && old.members.some((m) => !next.members.some((n) => n.kind === m.kind && n.key === m.key)))
  );
}

const INSTALLED: InstalledApp[] = [
  { exeName: "Code.exe", name: "Visual Studio Code", path: "C:\\Apps\\Code.exe" },
  { exeName: "Discord.exe", name: "Discord", path: "C:\\Apps\\Discord.exe" },
  { exeName: "steam.exe", name: "Steam", path: "C:\\Apps\\steam.exe" },
  { exeName: "blender.exe", name: "Blender", path: "C:\\Apps\\blender.exe" },
  { exeName: "Zoom.exe", name: "Zoom Workplace", path: "C:\\Apps\\Zoom.exe" },
  { exeName: "obs64.exe", name: "OBS Studio", path: "C:\\Apps\\obs64.exe" },
];
let nextAppId = 100;

let focusActive: FocusStatus | null = null;
const focusHistory = [
  { id: 3, label: "Deep work", mode: "focus" as const, subject: null, goalText: "Finish chapter 3", goalId: null, day: today(), start: `${today()} 09:10:00`, end: `${today()} 10:00:00`, plannedSecs: 3000, actualSecs: 3000, completed: true },
  { id: 2, label: "Pomodoro", mode: "focus" as const, subject: null, goalText: null, goalId: null, day: addDays(today(), -1), start: `${addDays(today(), -1)} 14:00:00`, end: `${addDays(today(), -1)} 14:25:00`, plannedSecs: 1500, actualSecs: 1500, completed: true },
  { id: 1, label: "Maths", mode: "study" as const, subject: "Maths", goalText: "Problem set 4", goalId: null, day: addDays(today(), -1), start: `${addDays(today(), -1)} 19:00:00`, end: `${addDays(today(), -1)} 19:40:00`, plannedSecs: 5400, actualSecs: 2400, completed: false },
];

/** The phone preview's extra history (#139): a paused, an interrupted and a long-named session. */
const phoneHistory = [
  { id: 6, label: "Algorithms", mode: "study" as const, subject: "Algorithms", goalText: null, goalId: null, day: today(), start: `${today()} 11:30:00`, end: `${today()} 11:55:00`, plannedSecs: 1500, actualSecs: 900, completed: false, paused: true },
  { id: 5, label: "Deep work", mode: "focus" as const, subject: null, goalText: null, goalId: null, day: addDays(today(), -2), start: `${addDays(today(), -2)} 20:20:00`, end: `${addDays(today(), -2)} 21:10:00`, plannedSecs: 5400, actualSecs: 2400, completed: false },
  { id: 4, label: "Comparative literature reading for the seminar on nineteenth century novels", mode: "study" as const, subject: null, goalText: null, goalId: null, day: addDays(today(), -3), start: `${addDays(today(), -3)} 16:00:00`, end: `${addDays(today(), -3)} 16:14:00`, plannedSecs: 1500, actualSecs: 840, completed: false },
];
const phoneEvent = { at: `${addDays(today(), -2)} 21:10:00`, kind: "closed", label: "Deep work" };
const phonePreview = () => new URLSearchParams(window.location.search).get("platform") === "android";

let goals: GoalStatus[] = [
  { id: 1, kind: "max_screen", categoryId: null, category: null, color: "#6366f1", target: 6 * 3600, title: null, enabled: true, current: 4 * 3600 + 1200, state: "on_track", label: "Keep screen time under 6h", byDevice: [] },
  { id: 2, kind: "min_category", categoryId: 2, category: "Education", color: "#0ea5e9", target: 7200, title: null, enabled: true, current: 2700, state: "in_progress", label: "Spend at least 2h on Education", byDevice: [{ id: "d0", name: "This PC", current: 1800 }, { id: "d3", name: "Pixel 8", current: 900 }] },
  { id: 3, kind: "max_category", categoryId: 6, category: "Social Media", color: "#ec4899", target: 1800, title: null, enabled: true, current: 2400, state: "exceeded", label: "Keep Social Media under 30m", byDevice: [] },
  { id: 4, kind: "min_focus_sessions", categoryId: null, category: null, color: "#6366f1", target: 3, title: null, enabled: true, current: 1, state: "in_progress", label: "Complete 3 focus sessions", byDevice: [] },
  { id: 5, kind: "custom", categoryId: null, category: null, color: "#6366f1", target: 1, title: "Read 20 pages", enabled: true, current: 0, state: "in_progress", label: "Read 20 pages", byDevice: [] },
  { id: 6, kind: "custom", categoryId: null, category: null, color: "#6366f1", target: 1, title: "Exercise for 30 minutes", enabled: true, current: 1, state: "achieved", label: "Exercise for 30 minutes", byDevice: [] },
];
let nextGoalId = 7;

let profiles: Profile[] = [
  { id: 1, name: "Study Mode", mode: "block", categories: ["Gaming", "Entertainment", "Social Media"], apps: [], sites: [], unblockOnBreaks: false, endEarly: "confirm", builtin: true },
  { id: 2, name: "Work Mode", mode: "block", categories: ["Gaming", "Entertainment"], apps: [], sites: ["reddit.com", "instagram.com", "x.com"], unblockOnBreaks: false, endEarly: "allow", builtin: true },
  { id: 3, name: "Deep Focus", mode: "allow_only", categories: ["Study", "Education", "Development", "Productivity"], apps: [], sites: ["google.com", "github.com", "stackoverflow.com"], unblockOnBreaks: false, endEarly: "strict", builtin: true },
  { id: 4, name: "Personal", mode: "block", categories: [], apps: [], sites: [], unblockOnBreaks: false, endEarly: "confirm", builtin: true },
];
let nextProfileId = 5;

function previewFor(id: number): BlockPreview {
  const p = profiles.find((x) => x.id === id)!;
  const all = [
    { name: "Steam", exeName: "steam.exe", category: "Gaming", path: null },
    { name: "Epic Games Launcher", exeName: "EpicGamesLauncher.exe", category: "Gaming", path: null },
    { name: "Spotify", exeName: "Spotify.exe", category: "Entertainment", path: null },
    { name: "Netflix", exeName: "Netflix.exe", category: "Entertainment", path: null },
    { name: "Discord", exeName: "Discord.exe", category: "Communication", path: null },
    { name: "Visual Studio Code", exeName: "Code.exe", category: "Development", path: null },
    { name: "Microsoft Word", exeName: "WINWORD.EXE", category: "Productivity", path: null },
    { name: "Anki", exeName: "anki.exe", category: "Study", path: null },
  ];
  const sites: Record<string, string> = {
    "youtube.com": "Entertainment", "netflix.com": "Entertainment", "twitch.tv": "Entertainment",
    "instagram.com": "Social Media", "reddit.com": "Social Media", "tiktok.com": "Social Media",
    "coursera.org": "Study", "khanacademy.org": "Study", "wikipedia.org": "Education", "github.com": "Development",
  };
  const inCats = (c: string) => p.categories.includes(c);
  const chosen = all.filter((a) => inCats(a.category) || p.apps.includes(a.exeName.toLowerCase()));
  const siteList = [...Object.entries(sites).filter(([, c]) => inCats(c)).map(([d]) => d), ...p.sites].sort();
  return p.mode === "allow_only"
    ? { mode: p.mode, blockedApps: all.filter((a) => !chosen.includes(a)), blockedSites: [], allowedApps: chosen, allowedSites: siteList }
    : { mode: p.mode, blockedApps: chosen, blockedSites: siteList, allowedApps: [], allowedSites: [] };
}

let notes: Note[] = [
  { id: 1, notebook: "Maths", title: "Limits", body: "A limit is the value a function approaches as the input approaches some point.\n\nSqueeze theorem: if g ≤ f ≤ h near a, and g and h share the limit L at a, then so does f.\n\n- [x] Redo exercise 2.3\n- [ ] Ask about epsilon-delta in class", focusSessionId: 3, sessionLabel: "Study session", createdAt: `${today()} 09:20:00`, updatedAt: `${today()} 09:40:00` },
  { id: 4, notebook: "Maths", title: "Derivatives cheat sheet", body: "Chain rule, product rule, quotient rule.\n\n- [x] Memorise the chain rule\n- [ ] Practise quotient rule questions\n- [ ] Make flashcards", focusSessionId: null, sessionLabel: null, createdAt: `${addDays(today(), -2)} 10:00:00`, updatedAt: `${addDays(today(), -2)} 10:30:00` },
  { id: 2, notebook: "Physics", title: "Newton's laws", body: "1. Inertia\n2. F = ma\n3. Action–reaction", focusSessionId: null, sessionLabel: null, createdAt: `${today()} 08:00:00`, updatedAt: `${today()} 08:05:00` },
  { id: 3, notebook: "Quick notes", title: "Email Prof. about deadline", body: "Email Prof. about deadline", focusSessionId: null, sessionLabel: null, createdAt: `${today()} 11:00:00`, updatedAt: `${today()} 11:00:00` },
];
let nextNoteId = 5;

let phoneBlocking = new URLSearchParams(window.location.search).has("blocker");
let mockPairCode: string | null = null;
let mockPause: PauseConfig = { enabled: false, secs: 10, allowMins: 15 };
const mockStudy: { subjects: StudySubject[]; tasks: StudyTask[]; entries: StudyEntry[] } = {
  subjects: [
    { id: "s1", name: "Computer science", color: "#6366f1", icon: "💻", weeklyGoalMins: 600, archived: false, aliases: [], deleted: false, todaySecs: 5400, weekSecs: 21600, totalSecs: 180000 },
    { id: "s2", name: "Maths", color: "#14b8a6", icon: "📐", weeklyGoalMins: 240, archived: false, aliases: [], deleted: false, todaySecs: 0, weekSecs: 7200, totalSecs: 64800 },
    { id: "s3", name: "German", color: "#f59e0b", icon: "🌍", weeklyGoalMins: null, archived: false, aliases: [], deleted: false, todaySecs: 1500, weekSecs: 3300, totalSecs: 20400 },
  ],
  tasks: [
    { id: "t1", subjectId: "s1", title: "Binary trees: traversal", due: "2026-12-05", notes: "Recursive first, then iterative.", doneAt: null, deleted: false, totalSecs: 4200 },
    { id: "t2", subjectId: "s2", title: "Problem set 4", due: "2026-12-01", notes: "", doneAt: null, deleted: false, totalSecs: 0 },
    { id: "t3", subjectId: "s3", title: "Chapter 2 vocabulary", due: null, notes: "", doneAt: "2026-11-30", deleted: false, totalSecs: 1800 },
  ],
  entries: [{ id: "e1", start: "2026-12-02 19:00:00", end: "2026-12-02 20:30:00", subjectId: "s2", taskId: null, note: "Textbook", deleted: false, countedSecs: 3600 }],
};
function mockStudyData(): StudyData {
  const now = new Date();
  return {
    subjects: mockStudy.subjects.map((x) => ({ ...x })),
    tasks: mockStudy.tasks.map((x) => ({ ...x })),
    entries: mockStudy.entries.map((x) => ({ ...x })),
    todaySecs: 6900,
    weekSecs: 32100,
    weekTrackedSecs: 28500,
    weekManualSecs: 3600,
    streakDays: 5,
    bestStreak: 12,
    days: Array.from({ length: 14 }, (_, i) => {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 13 + i);
      return { day: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`, trackedSecs: ((i * 37) % 11) * 900, manualSecs: i % 4 === 0 ? 2700 : 0 };
    }),
  };
}
const MOCK_ITEMS = [
  { id: "two-sum", title: "Two Sum", difficulty: "easy", topics: ["Arrays"], attempts: 1, solved: true, own: false },
  { id: "number-of-islands", title: "Number of Islands", difficulty: "medium", topics: ["Graphs"], attempts: 0, solved: false, own: false },
  { id: "binary-tree-maximum-path-sum", title: "Binary Tree Maximum Path Sum", difficulty: "hard", topics: ["Trees"], attempts: 0, solved: false, own: false },
];
let mockUnlock: UnlockStatus = { config: { enabled: false, difficulties: ["easy"], topic: "", perDay: 3 }, extension: true, checker: false, left: null, reason: "Solve to unlock is off" };
let mockChallenge: Challenge | null = null;
let mockResults: Challenge[] = [
  { id: "c0", track: "leetcode", item: "two-sum", title: "Two Sum", difficulty: "easy", topics: ["Arrays"], url: "https://leetcode.com/problems/two-sum/", start: "2026-12-02 18:00:00", end: "2026-12-02 18:14:00", limitMins: 30, outcome: "accepted", verified: true, device: "d2", last: "Accepted", unlock: null },
];
let mockGoal: number | null = 420;
const dots = (pattern: string) => pattern.split("").map((c) => c === "1");
function mockProgress(): ProgressData {
  const now = new Date();
  const mon = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
  const d = (offset: number) => {
    const x = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + offset);
    return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
  };
  const week = (o: number, scale: number, goal: number | null) => ({
    from: d(o),
    to: d(o + 6),
    partial: o === 0,
    activeSecs: Math.round(30 * 3600 * scale),
    prevActiveSecs: Math.round(34 * 3600 * scale),
    productiveSecs: Math.round(14 * 3600 * scale),
    prevProductiveSecs: Math.round(12 * 3600 * scale),
    distractingSecs: Math.round(6 * 3600 * scale),
    prevDistractingSecs: Math.round(9 * 3600 * scale),
    focusSecs: Math.round(6 * 3600 * scale),
    focusSessions: Math.round(9 * scale),
    urgesResisted: 7,
    urges: 12,
    bestDay: [d(o + 1), 4 * 3600 + 1200] as [string, number],
    changes: [
      { name: "Gaming", secs: 7200, prevSecs: 14400, pct: -50 },
      { name: "Social Media", secs: 9000, prevSecs: 7200, pct: 25 },
    ],
    goalMins: goal,
  });
  return {
    streaks: [
      { kind: "focus", days: 4, best: 9, available: true, recent: dots("011111111100101001111") },
      { kind: "limits", days: 2, best: 6, available: true, recent: dots("110111111000110110011") },
    ],
    achievements: [
      { id: "first_focus", title: "First focus session", detail: "Finish a focus session.", earned: true, progress: 1 },
      { id: "focus_10", title: "Ten sessions", detail: "Finish 10 focus sessions (23 so far).", earned: true, progress: 1 },
      { id: "focus_hours_25", title: "25 hours of focus", detail: "19 of 25 hours focused.", earned: false, progress: 0.76 },
      { id: "focus_week", title: "A week of focus", detail: "Focus every day for 7 days in a row (best: 9).", earned: true, progress: 1 },
      { id: "limits_week", title: "Seven days within limits", detail: "Stay within all your daily limits for 7 days in a row (best: 6).", earned: false, progress: 6 / 7 },
      { id: "urges_10", title: "Let it go", detail: 'Say "Not now" to a pause 10 times (7 so far).', earned: false, progress: 0.7 },
      { id: "cut_back", title: "Gaming down 50%", detail: "Last week: 2h on Gaming, down from 4h.", earned: true, progress: 1 },
      { id: "week_goal", title: "Weekly goal met", detail: "Set a goal for the week and keep to it.", earned: false, progress: 0 },
    ],
    thisWeek: week(0, 0.4, mockGoal),
    lastWeek: week(-7, 1, null),
  };
}
const STUDY_UUID = "0193f3a0-0000-7000-8000-000000000001";
let mockSchedules: Schedule[] = [
  { id: "s1", name: "Bedtime", start: "22:30", end: "07:00", days: [true, true, true, true, true, true, true], profile: STUDY_UUID, enabled: true },
  { id: "s2", name: "School hours", start: "09:00", end: "15:00", days: [true, true, true, true, true, false, false], profile: "0193f3a0-0000-7000-8000-000000000002", enabled: false },
];
/** A schedule is "on" in the preview when its hours include now, or always with ?schedule. */
function scheduleStatus(): ScheduleStatus {
  const now = new Date();
  const hm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  const forced = new URLSearchParams(window.location.search).has("schedule");
  const on = mockSchedules.find((s) => s.enabled && (forced || (s.start < s.end ? s.start <= hm && hm < s.end : hm >= s.start || hm < s.end)));
  const day = now.toISOString().slice(0, 10);
  return {
    schedules: mockSchedules.map((s) => ({ ...s })),
    active: on ? { id: on.id, name: on.name, until: `${day} ${on.end}:00`, profileId: 1, profileName: "Study Mode" } : null,
    profiles: [
      { uuid: STUDY_UUID, name: "Study Mode" },
      { uuid: "0193f3a0-0000-7000-8000-000000000002", name: "Work Mode" },
    ],
  };
}
let mockPaired = [{ id: "a1b2c3d4e5f6", browser: "chrome", paired: "2026-11-30 09:12" }];
// Preview a stopped blocker with ?blocker=stopped
const mockBlockerStopped = new URLSearchParams(window.location.search).get("blocker") === "stopped";
let mockSites = false;
// Preview protection switched off with ?off=apps,usage,sites
const mockOff = new Set((new URLSearchParams(window.location.search).get("off") ?? "").split(",").filter(Boolean));
let mockProtectionReminders = true;
let mockHideRecents = true;
let mockFirst: FocusFirstConfig = { enabled: true, mins: 180, profile: null, weekdaysOnly: false, skippedDay: null, devices: [] };
let mockFirstProfile = 1;
function focusFirstStatus(): FocusFirstStatus {
  const productiveSecs = 47 * 60;
  const targetSecs = mockFirst.mins * 60;
  const skippedToday = mockFirst.skippedDay === today();
  const p = profiles.find((x) => x.id === mockFirstProfile);
  return {
    config: mockFirst,
    profileId: p?.id ?? null,
    profileName: p?.name ?? null,
    productiveSecs,
    targetSecs,
    appliesToday: mockFirst.enabled,
    skippedToday,
    blocking: mockFirst.enabled && !skippedToday && productiveSecs < targetSecs,
  };
}
let phoneAccess = false;
let retention: number | null = null;
const mockPaused: Record<string, boolean> = { d2: true };
const mockSyncOff: Record<string, boolean> = { d3: true };

const sync: SyncStatus = {
  signedIn: false,
  enabled: false,
  email: null,
  server: null,
  deviceId: "d1",
  deviceName: "Home PC",
  state: "off",
  lastSync: null,
  lastError: null,
  pending: 0,
  otherDevices: 0,
};
if (phonePreview()) sync.deviceName = "Pixel 8";
// Preview Account and sync signed in with ?signedin (signed out by default)
if (new URLSearchParams(window.location.search).has("signedin"))
  Object.assign(sync, { signedIn: true, enabled: true, email: "you@example.com", server: "https://sync.example", state: "idle", lastSync: "2026-12-08 09:00:00", otherDevices: 2 });

let resources: Resource[] = [
  { id: 1, title: "Google Scholar", url: "https://scholar.google.com", subject: null },
  { id: 2, title: "Khan Academy", url: "https://www.khanacademy.org", subject: null },
  { id: 3, title: "Coursera", url: "https://www.coursera.org", subject: null },
  { id: 4, title: "MIT OCW Calculus", url: "https://ocw.mit.edu/courses/18-01sc", subject: "Maths" },
];
let nextResourceId = 5;

function stamp(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

function startFocus(plan: FocusPlan, devices: string[] = []): FocusStatus {
  const start = new Date();
  const end = new Date(start.getTime() + plan.focusMins * 60000);
  focusActive = {
    label: plan.label, phase: "focus", round: 1, rounds: plan.rounds, startedAt: stamp(start), endsAt: stamp(end),
    remainingSecs: plan.focusMins * 60, totalSecs: plan.focusMins * 60, plan,
    mode: plan.mode, subject: plan.subject, goalText: plan.goalText,
    planEndsAt: stamp(new Date(start.getTime() + (plan.focusMins * plan.rounds + plan.breakMins * (plan.rounds - 1)) * 60000)),
    profileName: profiles.find((p) => p.id === plan.profileId)?.name ?? null,
    blocking: plan.profileId != null,
    preview: plan.profileId != null ? previewFor(plan.profileId) : null,
    endEarly: profiles.find((p) => p.id === plan.profileId)?.endEarly ?? "allow",
    paused: false, canPause: true, stopWaitSecs: null,
    run: devices.length ? { id: "run1", joined: false, origin: "This PC", devices } : null,
  };
  return focusActive;
}


// Preview the mini timer (/?timers#mini): ?timers runs a session and a challenge,
// ?timers=focus or ?timers=challenge only one, ?timers=long both with long names.
{
  const t = new URLSearchParams(window.location.search).get("timers");
  if (t !== null) {
    const long = t === "long";
    if (t !== "challenge") {
      const s = startFocus({
        label: long ? "Revising for the algorithms and data structures final exam" : "Trees practice",
        focusMins: 25, breakMins: 5, longBreakMins: 15, rounds: 4, profileId: null, mode: "study",
        subject: null, goalText: "Finish chapter 3", goalId: null, task: null, taskTitle: null,
      });
      focusActive = { ...s, round: 2, endsAt: stamp(new Date(Date.now() + 14 * 60000 + 12000)) };
    }
    if (t !== "focus") {
      const i = MOCK_ITEMS[long ? 2 : 1];
      mockChallenge = {
        id: "c1", track: "leetcode", item: i.id, title: i.title, difficulty: i.difficulty, topics: i.topics,
        url: `https://leetcode.com/problems/${i.id}/`, start: stamp(new Date(Date.now() - 11 * 60000 - 20000)), end: null,
        limitMins: 30, outcome: "running", verified: false, device: "this-pc", last: null, unlock: null,
      };
    }
  }
}

function goalLabel(kind: string, cat: string | null, target: number): string {
  const f = (s: number) => (s >= 3600 ? `${Math.floor(s / 3600)}h${s % 3600 ? ` ${Math.round((s % 3600) / 60)}m` : ""}` : `${Math.round(s / 60)}m`);
  if (kind === "max_screen") return `Keep screen time under ${f(target)}`;
  if (kind === "min_category") return `Spend at least ${f(target)} on ${cat}`;
  if (kind === "max_category") return `Keep ${cat} under ${f(target)}`;
  return `Complete ${target} focus session${target === 1 ? "" : "s"}`;
}

const settings: Settings & { systemSiteBlocking?: boolean } = {
  paused: false,
  idleThresholdSecs: 300,
  autostart: true,
  theme: "system",
  overridesPerDay: 1,
  goalReminder: "20:00",
  dashboardLayout: "",
  notificationsEnabled: true,
  mediaCard: true,
  showQuotes: true,
  breakReminderMins: 120,
  websiteTracking: true,
  dataDir: "C:\\Users\\you\\AppData\\Roaming\\com.focustrack.app",
};

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  // murmur3 finaliser so similar strings give unrelated values
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

function appSecs(appIdx: number, day: string): number {
  const [, , , , mins] = APPS[appIdx];
  const weekend = [0, 6].includes(new Date(day).getDay());
  const factor = 0.4 + hash(day + appIdx) * 1.2;
  const isToday = day === today();
  const portion = isToday ? Math.min(1, new Date().getHours() / 20) : 1;
  return Math.round(mins * 60 * factor * portion * (weekend && appIdx === 1 ? 0.3 : 1));
}

function appsFor(from: string, to: string): AppUsage[] {
  const out = APPS.map(([id, name, exeName, categoryId], idx) => {
    const cat = CATEGORIES.find((c) => c.id === categoryId)!;
    let secs = 0;
    let sessions = 0;
    for (let d = from; d <= to; d = addDays(d, 1)) {
      secs += appSecs(idx, d);
      sessions += 1 + Math.floor(hash(d + name) * 6);
    }
    const phoneOnly = exeName.startsWith("com.");
    const devices = splitByDevice(secs).filter((d) => (d.platform === "android") === phoneOnly);
    return { id, name, exeName, categoryId, category: cat.name, color: cat.color, kind: cat.kind, secs, sessions, members: [id], devices };
  });
  return out.sort((a, b) => b.secs - a.secs);
}

/** Sample: each device's part of a total. */
function splitByDevice(secs: number) {
  return DEVICE_SHARES.map(([d, share]) => ({ id: d.id, name: d.name, platform: d.platform, secs: Math.round(secs * share) })).filter((d) => d.secs > 0);
}

function sitesFor(from: string, to: string): SiteUsage[] {
  const out = SITES.map(([id, domain, categoryId, mins]) => {
    const cat = CATEGORIES.find((c) => c.id === categoryId)!;
    let secs = 0;
    let sessions = 0;
    for (let d = from; d <= to; d = addDays(d, 1)) {
      const isToday = d === today();
      const portion = isToday ? Math.min(1, new Date().getHours() / 20) : 1;
      secs += Math.round(mins * 60 * (0.4 + hash(d + domain) * 1.2) * portion);
      sessions += 2 + Math.floor(hash(domain + d) * 8);
    }
    return { id, domain, categoryId, category: cat.name, color: cat.color, kind: cat.kind, secs, sessions, devices: splitByDevice(secs).filter((d) => d.platform !== "android") };
  });
  return out.sort((a, b) => b.secs - a.secs);
}

function categoriesFor(apps: AppUsage[]): CategoryUsage[] {
  const map = new Map<string, CategoryUsage>();
  for (const a of apps) {
    const c = map.get(a.category) ?? { name: a.category, color: a.color, kind: a.kind, secs: 0 };
    c.secs += a.secs;
    map.set(a.category, c);
  }
  return [...map.values()].filter((c) => c.secs > 0).sort((a, b) => b.secs - a.secs);
}

function daysFor(from: string, to: string): DayTotal[] {
  const out: DayTotal[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const active = APPS.reduce((s, _, i) => s + appSecs(i, d), 0);
    out.push({ day: d, activeSecs: active, idleSecs: Math.round(active * (0.08 + hash(d) * 0.1)) });
  }
  return out;
}

function hourly(total: number): number[] {
  const shape = [0, 0, 0, 0, 0, 0, 0, 0.2, 0.6, 1, 1, 0.9, 0.5, 0.8, 1, 1, 0.9, 0.7, 0.5, 0.7, 0.9, 0.8, 0.4, 0.1];
  const sum = shape.reduce((a, b) => a + b, 0);
  return shape.map((v) => Math.round((v / sum) * total));
}

function avg(days: DayTotal[]): number {
  const used = days.filter((d) => d.activeSecs > 0);
  return used.length ? Math.round(used.reduce((s, d) => s + d.activeSecs, 0) / used.length) : 0;
}

function split(cats: CategoryUsage[]) {
  return {
    productiveSecs: cats.filter((c) => c.kind === "productive").reduce((s, c) => s + c.secs, 0),
    distractingSecs: cats.filter((c) => c.kind === "distracting").reduce((s, c) => s + c.secs, 0),
  };
}

const DEVICE_SHARES: [Omit<DeviceTotal, "activeSecs" | "idleSecs" | "lastActivity">, number][] = [
  [{ id: "d1", name: "Home PC", platform: "windows", current: true }, 0.55],
  [{ id: "d2", name: "Study laptop", platform: "windows", current: false }, 0.3],
  [{ id: "d3", name: "Pixel 8", platform: "android", current: false }, 0.15],
];

/** Sample data as if three devices were synced; a filter scales the headline numbers. */
function withDevices<T extends { activeSecs: number; idleSecs: number; screenSecs?: number }>(x: T, device?: string): T & { devices: DeviceTotal[]; uniqueActiveSecs: number; devicesUniqueSecs: number } {
  const total = x.activeSecs;
  const devices = DEVICE_SHARES.map(([d, share], i) => ({
    ...d,
    current: phonePreview() ? d.platform === "android" : d.current,
    activeSecs: Math.round(total * share),
    idleSecs: Math.round(x.idleSecs * share),
    lastActivity: d.current ? null : new Date(Date.now() - (i * 4 + 2) * 60_000).toISOString().slice(0, 19).replace("T", " "),
  }));
  const share =
    !device || device === "all" ? 1 : device === "desktop" ? 0.85 : device === "mobile" ? 0.15 : (DEVICE_SHARES.find(([d]) => d.id === device)?.[1] ?? 1);
  const scaled = { ...x, activeSecs: Math.round(x.activeSecs * share), idleSecs: Math.round(x.idleSecs * share) };
  if (x.screenSecs !== undefined) scaled.screenSecs = Math.round(x.screenSecs * share);
  return { ...scaled, devices, uniqueActiveSecs: Math.round(scaled.activeSecs * (share === 1 || share === 0.85 ? 0.88 : 1)), devicesUniqueSecs: Math.round(total * 0.88) };
}

function dashboard(): Omit<Dashboard, "uniqueActiveSecs" | "devices" | "devicesUniqueSecs"> {
  const t = today();
  const apps = appsFor(t, t);
  const cats = categoriesFor(apps);
  const [day] = daysFor(t, t);
  const week = daysFor(addDays(t, -6), t);
  const sinceDate = new Date(Date.now() - 23 * 60 * 1000);
  const p = (n: number) => String(n).padStart(2, "0");
  return {
    today: t,
    screenSecs: day.activeSecs + day.idleSecs,
    activeSecs: day.activeSecs,
    idleSecs: day.idleSecs,
    prevDayActiveSecs: daysFor(addDays(t, -1), addDays(t, -1))[0].activeSecs,
    dailyAvgSecs: avg(daysFor(addDays(t, -29), t)),
    weeklyAvgSecs: Math.round(week.reduce((s, d) => s + d.activeSecs, 0) / 7),
    sessionCount: 4,
    ...split(cats),
    topApps: apps.slice(0, 8),
    topSites: sitesFor(t, t).slice(0, 8),
    siteSecs: sitesFor(t, t).reduce((s, x) => s + x.secs, 0),
    categories: cats,
    week,
    hourly: hourly(day.activeSecs).map((v, h) => (h > new Date().getHours() ? 0 : v)),
    live: {
      state: settings.paused ? "paused" : "active",
      appName: settings.paused ? null : "Visual Studio Code",
      exeName: settings.paused ? null : "Code.exe",
      domain: null,
      since: settings.paused
        ? null
        : `${t} ${p(sinceDate.getHours())}:${p(sinceDate.getMinutes())}:${p(sinceDate.getSeconds())}`,
      idleSecs: 2,
    },
  };
}

function report(from: string, to: string): Omit<Report, "uniqueActiveSecs" | "devices" | "devicesUniqueSecs" | "comparison"> {
  const apps = appsFor(from, to);
  const cats = categoriesFor(apps);
  const days = daysFor(from, to);
  const len = days.length;
  const prev = daysFor(addDays(from, -len), addDays(from, -1));
  const active = days.reduce((s, d) => s + d.activeSecs, 0);
  const isWeekend = (d: DayTotal) => [0, 6].includes(new Date(d.day).getDay());
  const hours = hourly(active);
  return {
    from,
    to,
    activeSecs: active,
    idleSecs: days.reduce((s, d) => s + d.idleSecs, 0),
    dailyAvgSecs: avg(days),
    prevActiveSecs: prev.reduce((s, d) => s + d.activeSecs, 0),
    weekdayAvgSecs: avg(days.filter((d) => !isWeekend(d))),
    weekendAvgSecs: avg(days.filter(isWeekend)),
    ...split(cats),
    peakHour: hours.indexOf(Math.max(...hours)),
    productivity: days.map((d) => ({
      day: d.day,
      productiveSecs: Math.round(d.activeSecs * (0.35 + hash(d.day + "p") * 0.2)),
      neutralSecs: Math.round(d.activeSecs * 0.3),
      distractingSecs: Math.round(d.activeSecs * (0.15 + hash(d.day + "d") * 0.15)),
    })),
    focusSecs: 5400 * Math.min(days.length, 7) / 3,
    focusSessions: Math.round(Math.min(days.length, 7) * 1.4),
    days,
    apps,
    sites: sitesFor(from, to),
    siteSecs: sitesFor(from, to).reduce((s, x) => s + x.secs, 0),
    categories: cats,
    hourly: hours,
    heatmap: Array.from({ length: 7 }, (_, wd) =>
      hourly(active / 7).map((v, h) => Math.round(v * (wd >= 5 ? 0.5 : 1) * (0.6 + hash(`${wd}-${h}`) * 0.8))),
    ),
  };
}

function siteHistory(from: string, to: string, search: string): SessionRow[] {
  const q = search.trim().toLowerCase();
  return history(from, to, "")
    .map((r, i) => {
      const [, domain, catId] = SITES[Math.floor(hash(r.start + i) * SITES.length)];
      const cat = CATEGORIES.find((c) => c.id === catId)!;
      return { ...r, appName: domain, exeName: "chrome", category: cat.name, color: cat.color };
    })
    .filter((r) => !q || [r.appName, r.category].some((x) => x.toLowerCase().includes(q)));
}

function history(from: string, to: string, search: string): SessionRow[] {
  const rows: SessionRow[] = [];
  let id = 1;
  const q = search.trim().toLowerCase();
  for (let d = to; d >= from && rows.length < 300; d = addDays(d, -1)) {
    let minute = 22 * 60;
    for (let i = 0; i < 14; i++) {
      const idx = Math.floor(hash(d + i) * APPS.length);
      const [, name, exe, catId] = APPS[idx];
      const cat = CATEGORIES.find((c) => c.id === catId)!;
      const len = 5 + Math.floor(hash(i + d) * 50);
      minute -= len + Math.floor(hash(d + i + "g") * 15);
      if (minute < 7 * 60) break;
      const fmt = (m: number) => `${d} ${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}:00`;
      const row = {
        id: id++, appName: name, exeName: exe, category: cat.name, color: cat.color,
        day: d, start: fmt(minute), end: fmt(minute + len), secs: len * 60,
      };
      if (!q || [name, exe, cat.name].some((s) => s.toLowerCase().includes(q))) rows.push(row);
    }
  }
  return rows;
}

export async function mock<T>(cmd: string, args: Record<string, unknown>): Promise<T> {
  await new Promise((r) => setTimeout(r, 120));
  const a = args as Record<string, never>;
  const result: unknown = (() => {
    switch (cmd) {
      case "get_dashboard":
        return withDevices(dashboard(), a.device);
      case "get_live_status":
        return dashboard().live;
      case "get_apps":
        return appsFor(a.from, a.to);
      case "get_categories":
        return CATEGORIES;
      case "get_challenges":
        return { tracks: [{ id: "leetcode", name: "LeetCode", topics: ["Arrays", "Graphs", "Trees"], count: 1889 }], active: mockChallenge, history: mockResults };
      case "get_running_challenge":
        return mockChallenge;
      case "start_challenge": {
        const c = a.choice as { item: string | null; limitMins: number };
        const i = MOCK_ITEMS.find((x) => x.id === c.item) ?? MOCK_ITEMS[1];
        mockChallenge = { id: "c1", track: "leetcode", item: i.id, title: i.title, difficulty: i.difficulty, topics: i.topics, url: "https://leetcode.com/problems/" + i.id + "/", start: new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 19).replace("T", " "), end: null, limitMins: c.limitMins, outcome: "running", verified: false, device: "this-pc", last: null, unlock: null };
        return mockChallenge;
      }
      case "find_problems": {
        const c = a.choice as { difficulties: string[]; topic: string };
        const found = MOCK_ITEMS.filter((x) => (!c.difficulties.length || c.difficulties.includes(x.difficulty)) && (!c.topic || x.topics.includes(c.topic)) && x.title.toLowerCase().includes(String(a.text).toLowerCase()));
        return { total: found.length, items: found };
      }
      case "add_problem":
        if (!/leetcode\.com\/problems\/[a-z0-9-]+/.test(String(a.link))) throw new Error("Paste a link like https://leetcode.com/problems/two-sum/");
        MOCK_ITEMS.push({ id: "own" + MOCK_ITEMS.length, title: "Added problem", difficulty: String(a.difficulty), topics: [], attempts: 0, solved: false, own: true });
        return null;
      case "swap_challenge":
        if (mockChallenge) mockChallenge = { ...mockChallenge, title: MOCK_ITEMS[0].title };
        return mockChallenge;
      case "get_unlock":
        return mockUnlock;
      case "set_unlock":
        mockUnlock = { ...mockUnlock, config: a.config as UnlockStatus["config"], left: 3 };
        return mockUnlock;
      case "finish_challenge":
        if (mockChallenge) mockResults = [{ ...mockChallenge, end: mockChallenge.start, outcome: a.outcome as Challenge["outcome"] }, ...mockResults];
        mockChallenge = null;
        return null;
      case "get_study":
        return mockStudyData();
      case "save_study_subject": {
        const x = a.subject as StudySubject;
        const old = mockStudy.subjects.find((s) => s.id === x.id);
        if (!x.name.trim()) throw new Error("Give the subject a name of up to 60 characters");
        if (old) Object.assign(old, x);
        else mockStudy.subjects.push({ ...x, id: `s${Date.now()}`, todaySecs: 0, weekSecs: 0, totalSecs: 0 });
        return x;
      }
      case "save_study_task": {
        const x = a.task as StudyTask;
        const old = mockStudy.tasks.find((t) => t.id === x.id);
        if (!x.title.trim()) throw new Error("Give the task a title of up to 120 characters");
        if (old) Object.assign(old, x);
        else mockStudy.tasks.push({ ...x, id: `t${Date.now()}`, totalSecs: 0 });
        return x;
      }
      case "save_study_entry": {
        const x = a.entry as StudyEntry;
        const secs = (new Date(x.end.replace(" ", "T")).getTime() - new Date(x.start.replace(" ", "T")).getTime()) / 1000;
        if (!(secs > 0)) throw new Error("Choose a start and an end time");
        const old = mockStudy.entries.find((e) => e.id === x.id);
        if (old) Object.assign(old, x, { countedSecs: secs });
        else mockStudy.entries.unshift({ ...x, id: `e${Date.now()}`, countedSecs: secs });
        return x;
      }
      case "delete_study_item":
        mockStudy.subjects = mockStudy.subjects.filter((x) => x.id !== a.id);
        mockStudy.tasks = mockStudy.tasks.filter((x) => x.id !== a.id);
        mockStudy.entries = mockStudy.entries.filter((x) => x.id !== a.id);
        return null;
      case "pause_focus":
        if (focusActive) focusActive = { ...focusActive, paused: true, canPause: false };
        return null;
      case "unpause_focus":
        if (focusActive) focusActive = { ...focusActive, paused: false, canPause: true };
        return null;
      case "get_progress":
        return mockProgress();
      case "set_week_goal":
        mockGoal = a.mins as number | null;
        return null;
      case "get_pause":
        return mockPause;
      case "set_pause":
        mockPause = a.config as PauseConfig;
        return mockPause;
      case "pause_status":
        return { key: "steam.exe", name: "Steam", secs: 10, allowMins: mockPause.allowMins, today: 3 };
      case "pause_answer":
        return null;
      case "get_urges":
        return { blocked: 5, resisted: 3, opened: 2, top: [{ name: "youtube.com", kind: "site", count: 6 }, { name: "Steam", kind: "app", count: 4 }, { name: "reddit.com", kind: "site", count: 2 }], days: [] };
      case "get_schedules":
        return scheduleStatus();
      case "set_schedules": {
        const list = (a.schedules as Schedule[]).map((x) => ({ ...x, id: x.id || `s${Math.random().toString(16).slice(2, 10)}` }));
        const on = scheduleStatus().active;
        const changed = on && !list.some((x) => JSON.stringify(x) === JSON.stringify(mockSchedules.find((y) => y.id === on.id)));
        if (changed && String(a.phrase ?? "").trim().toLowerCase() !== "i want to stop") {
          throw new Error(`${on.name} is blocking now. Type "I want to stop" to change it`);
        }
        mockSchedules = list;
        return scheduleStatus();
      }
      case "get_monthly": {
        // Seven months, the newest one partly done.
        const now = new Date();
        return Array.from({ length: 7 }, (_, i) => {
          const d = new Date(now.getFullYear(), now.getMonth() - 6 + i, 1);
          const days = i === 6 ? now.getDate() : 30 - (i % 3);
          const avg = (4.2 + Math.sin(i) * 1.1) * 3600;
          return {
            month: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`,
            activeSecs: Math.round(avg * days),
            idleSecs: Math.round(avg * days * 0.12),
            activeDays: days,
          };
        });
      }
      case "get_report": {
        const r = withDevices(report(a.from, a.to), a.device);
        return {
          ...r,
          comparison: r.devices.map((d, i) => ({
            ...d,
            dailyAvgSecs: Math.round(r.dailyAvgSecs * DEVICE_SHARES[i][1]),
            weekdayAvgSecs: Math.round(r.weekdayAvgSecs * DEVICE_SHARES[i][1]),
            weekendAvgSecs: Math.round(r.weekendAvgSecs * DEVICE_SHARES[i][1] * (d.platform === "android" ? 1.8 : 0.7)),
            productiveSecs: Math.round(d.activeSecs * (d.platform === "android" ? 0.15 : 0.6)),
            distractingSecs: Math.round(d.activeSecs * (d.platform === "android" ? 0.7 : 0.2)),
            topCategory: d.platform === "android" ? "Social Media" : "Development",
            topApp: d.platform === "android" ? "Instagram" : "Visual Studio Code",
          })),
        };
      }
      case "get_devices":
        return withDevices(report(a.from, a.to)).devices;
      case "get_history":
        return a.kind === "websites" ? siteHistory(a.from, a.to, a.search ?? "") : history(a.from, a.to, a.search ?? "");
      case "get_websites":
        return sitesFor(a.from, a.to);
      case "get_app_sites":
        return APP_SITES.map((p) => ({ ...p }));
      case "get_browser_status":
        return {
          serverRunning: true,
          port: 17865,
          browsers: [{ browser: "chrome", lastSeenSecs: 4, connected: true }],
          unprotected: ["firefox"],
          systemBlocking: { enabled: settings.systemSiteBlocking ?? true, elevated: false, sites: 0, error: null, stale: false },
        } satisfies BrowserStatus;
      case "clear_site_blocks":
        return null;
      case "set_system_site_blocking":
        settings.systemSiteBlocking = a.enabled;
        return null;
      case "get_limits":
        return limits.map((l) => ({ ...l }));
      case "set_limit": {
        const l = args as unknown as LimitStatus;
        const existing = limits.find((x) => x.targetType === l.targetType && x.targetId === l.targetId);
        const name =
          l.targetType === "app"
            ? APPS.find((x) => x[0] === l.targetId)?.[1] ?? "App"
            : SITES.find((x) => x[0] === l.targetId)?.[1] ?? "site";
        if (existing && loosens(existing, l)) checkLock(a.phrase, existing);
        const plan = { baseLimitSecs: l.dailyLimitSecs, daySecs: l.daySecs ?? [], period: l.period ?? "day" };
        if (existing) Object.assign(existing, l, plan, l.reach === "all" ? {} : { othersSecs: 0 });
        else limits.push({ ...l, ...plan, id: nextLimitId++, name, color: "#6366f1", usedSecs: 600, othersSecs: l.reach === "all" ? 240 : 0, label: l.label ?? null, members: l.members ?? [] });
        return null;
      }
      case "delete_limit": {
        const gone = limits.find((l) => l.id === a.id);
        if (gone) checkLock(a.phrase, gone);
        limits = limits.filter((l) => l.id !== a.id);
        return null;
      }
      case "delete_all_data":
        checkLock(a.phrase);
        return null;
      case "check_limit_lock":
        checkLock(a.phrase);
        return null;
      case "set_media_card":
        settings.mediaCard = a.enabled;
        return null;
      case "set_notifications_enabled":
        settings.notificationsEnabled = a.enabled;
        return null;
      case "set_show_quotes":
        settings.showQuotes = a.enabled;
        return null;
      case "set_break_reminder":
        settings.breakReminderMins = a.mins;
        return null;
      case "get_installed_apps":
        return INSTALLED;
      case "ensure_app":
        return APPS.find((x) => x[2].toLowerCase() === String(a.exeName).toLowerCase())?.[0] ?? nextAppId++;
      case "get_focus": {
        if (focusActive) {
          const left = Math.max(0, Math.round((new Date(focusActive.endsAt.replace(" ", "T")).getTime() - Date.now()) / 1000));
          focusActive = { ...focusActive, remainingSecs: left };
        }
        const all = phonePreview() ? [...phoneHistory, ...focusHistory].sort((x, y) => y.start.localeCompare(x.start)) : focusHistory;
        const hist = a.mode ? all.filter((h) => h.mode === a.mode) : all;
        return { active: focusActive, todaySecs: 3000, todaySessions: 1, weekSecs: 6900, weekSessions: 2, streakDays: 2, history: hist, stopPhrase: "I want to stop" };
      }
      case "start_focus":
        return startFocus(a.plan, (a.devices as string[] | undefined) ?? []);
      case "stop_focus": {
        const rule = focusActive?.endEarly ?? "allow";
        if (rule !== "allow" && String(a.phrase ?? "").trim().toLowerCase() !== "i want to stop")
          throw new Error('Type "I want to stop" to end the session early');
        focusActive = null;
        return null;
      }
      case "request_stop_focus":
        if (focusActive) focusActive = { ...focusActive, stopWaitSecs: 0 };
        return 0;
      case "preview_profile":
        return previewFor(a.profileId);
      case "get_profiles":
        return profiles.map((p) => ({ ...p }));
      case "save_profile": {
        const p = a.profile as unknown as Profile;
        if (p.id) profiles = profiles.map((x) => (x.id === p.id ? { ...p, builtin: x.builtin } : x));
        else profiles.push({ ...p, id: nextProfileId++, builtin: false });
        return p.id ?? nextProfileId - 1;
      }
      case "delete_profile":
        profiles = profiles.filter((p) => p.id !== a.id || p.builtin);
        return null;
      case "toggle_goal": {
        const g = goals.find((x) => x.id === a.id);
        if (g) {
          g.current = g.current ? 0 : 1;
          g.state = g.current ? "achieved" : "in_progress";
        }
        return !!g?.current;
      }
      case "get_notebooks": {
        const map = new Map<string, { name: string; count: number; updatedAt: string }>();
        for (const n of notes) {
          const nb = map.get(n.notebook) ?? { name: n.notebook, count: 0, updatedAt: n.updatedAt };
          nb.count++;
          if (n.updatedAt > nb.updatedAt) nb.updatedAt = n.updatedAt;
          map.set(n.notebook, nb);
        }
        return [...map.values()].sort((x, y) => y.updatedAt.localeCompare(x.updatedAt));
      }
      case "get_notes": {
        const q = String(a.search ?? "").toLowerCase();
        return notes
          .filter((n) => (!a.notebook || n.notebook === a.notebook) && (!q || (n.title + n.body).toLowerCase().includes(q)))
          .sort((x, y) => y.updatedAt.localeCompare(x.updatedAt));
      }
      case "create_note": {
        const n: Note = {
          id: nextNoteId++, notebook: String(a.notebook || "General"), title: String(a.title), body: String(a.body),
          focusSessionId: null, sessionLabel: focusActive?.label ?? null, createdAt: stamp(new Date()), updatedAt: stamp(new Date()),
        };
        notes.push(n);
        return n;
      }
      case "update_note": {
        const n = notes.find((x) => x.id === a.id)!;
        Object.assign(n, { notebook: a.notebook || "General", title: a.title, body: a.body, updatedAt: stamp(new Date()) });
        return { ...n };
      }
      case "delete_note":
        notes = notes.filter((n) => n.id !== a.id);
        return null;
      case "get_resources":
        return resources;
      case "add_resource":
        if (!/^https?:\/\//.test(String(a.url))) throw new Error("Enter a full web address starting with https://");
        resources.push({ id: nextResourceId++, title: a.title, url: a.url, subject: a.subject });
        return null;
      case "delete_resource":
        resources = resources.filter((r) => r.id !== a.id);
        return null;
      case "open_url":
        window.open(String(a.url), "_blank", "noopener");
        return null;
      case "show_mini_timer":
        return null;
      case "show_account_window":
        window.open("/#account", "_blank");
        return null;
      case "close_account_window":
        if (window.location.hash.startsWith("#account")) window.close();
        return null;
      case "pairing_status":
        return { code: mockPairCode, expiresInSecs: mockPairCode ? 240 : null, browsers: mockPaired, unpairedRecently: true };
      case "start_pairing":
        mockPairCode = "482913";
        return { code: mockPairCode, expiresInSecs: 300, browsers: mockPaired, unpairedRecently: true };
      case "unpair_browser":
        mockPaired = mockPaired.filter((b) => b.id !== a.id);
        return null;
      case "quit_status": {
        // Preview the quit dialog with ?quit[=allow|confirm|strict] (confirm by default)
        const q = new URLSearchParams(window.location.search).get("quit");
        if (q === null) return null;
        const rule = q === "allow" || q === "strict" ? q : "confirm";
        return { kind: "session", label: "Deep work", rule, waitSecs: null, phrase: "I choose to stop" };
      }
      case "request_quit":
        return 5; // strict: seconds to wait after asking
      case "confirm_quit":
        return null;
      case "get_focus_events":
        return [
          // Preview the "was interrupted" notice with ?interrupted
          ...(new URLSearchParams(window.location.search).has("interrupted")
            ? [{ at: stamp(new Date(Date.now() - 10 * 60 * 1000)), kind: "quit", label: "Deep work" }]
            : []),
          ...(phonePreview() ? [phoneEvent] : []),
          { at: "2026-11-29 21:14:00", kind: "quit", label: "Deep work" },
          { at: "2026-11-27 16:02:00", kind: "closed", label: "Pomodoro" },
        ];
      case "check_update":
        // Preview the update banner with ?update=1
        return new URLSearchParams(window.location.search).has("update")
          ? { current: "1.3.0", version: "1.3.1", notes: null, downloadUrl: phonePreview() ? "https://example.com/FocusTrack.apk" : null }
          : null;
      case "install_update":
        // Preview a phone's download progress; ?update=fail shows the error.
        if (phonePreview()) (a.onProgress as (percent: number) => void)(40);
        if (new URLSearchParams(window.location.search).get("update") === "fail") throw "Couldn't update: no connection";
        return null;
      case "get_platform":
        // Preview the phone app with ?platform=android
        return new URLSearchParams(window.location.search).get("platform") ?? "windows";
      case "get_insets":
        return { top: 0, bottom: 0 };
      case "phone_usage_access":
        return phoneAccess;
      case "open_usage_access":
        mockOff.delete("usage");
        phoneAccess = true;
        return null;
      case "get_focus_first":
        return focusFirstStatus();
      case "set_focus_first": {
        const cfg = (args as { config: FocusFirstConfig }).config;
        const fewer = cfg.devices.length > 0 && (mockFirst.devices.length === 0 || mockFirst.devices.some((d) => !cfg.devices.includes(d)));
        const loosen = mockFirst.enabled && (!cfg.enabled || cfg.mins < mockFirst.mins || fewer);
        if (focusFirstStatus().blocking && loosen && String(a.phrase ?? "").toLowerCase() !== "i want to give up")
          throw new Error('Type "I want to give up" to loosen Focus first');
        mockFirst = { ...cfg, skippedDay: mockFirst.skippedDay };
        if (a.profileId) mockFirstProfile = a.profileId;
        return focusFirstStatus();
      }
      case "skip_focus_first":
        if (String(a.phrase ?? "").toLowerCase() !== "i want to give up") throw new Error('Type "I want to give up" to skip Focus first today');
        mockFirst = { ...mockFirst, skippedDay: today() };
        return focusFirstStatus();
      case "phone_blocking":
        return phoneBlocking;
      case "open_app_info":
        return null;
      case "ensure_phone_notifications":
        return null;
      case "phone_blocking_status":
        return { enabled: phoneBlocking, running: phoneBlocking && !mockBlockerStopped, canRepair: false, xiaomi: true, hideRecents: mockHideRecents };
      case "set_phone_hide_recents":
        mockHideRecents = Boolean(a.enabled);
        return null;
      case "open_autostart":
        return null;
      case "repair_phone_blocking":
        return false;
      case "phone_site_blocking":
        return { enabled: mockSites, running: mockSites };
      case "phone_protection":
        return { off: [...mockOff], reminders: mockProtectionReminders };
      case "set_phone_protection_reminders":
        mockProtectionReminders = Boolean(a.enabled);
        return null;
      case "set_phone_site_blocking":
        mockSites = Boolean(a.enabled);
        mockOff.delete("sites");
        return mockSites;
      case "open_phone_blocking":
        mockOff.delete("apps");
        phoneBlocking = true;
        return null;
      case "import_phone_usage":
        return phoneAccess ? 3 : null;
      case "sync_status":
        return { ...sync };
      case "sync_sign_up":
      case "sync_sign_in": {
        if (!String(a.email).includes("@")) throw new Error("Enter a valid email address");
        if (cmd === "sync_sign_up" && String(a.password).length < 10) throw new Error("Use a password of at least 10 characters");
        Object.assign(sync, { signedIn: true, enabled: true, email: a.email, server: a.server, deviceName: a.deviceName, state: "idle", lastSync: new Date().toISOString().slice(0, 19).replace("T", " "), otherDevices: 1 });
        return cmd === "sync_sign_up" ? "FT1-7K3M-QX9P-2HDW-V8RT-NC4J-6YBF-ZA1E-5GKS-0PWM-3TQV-H7XD-9RNC-JB2-4F8" : null;
      }
      case "sync_sign_out":
        Object.assign(sync, { signedIn: false, enabled: false, email: null, state: "off", otherDevices: 0 });
        return null;
      case "sync_now":
        sync.lastSync = new Date().toISOString().slice(0, 19).replace("T", " ");
        return null;
      case "sync_set_enabled":
        Object.assign(sync, { enabled: a.enabled, state: a.enabled ? "idle" : "off" });
        return null;
      case "sync_devices": {
        const linked = [
          { id: sync.deviceId, name: sync.deviceName, platform: "windows", appVersion: "1.2.0", lastSeen: new Date().toISOString(), online: true, lastActivity: null, paused: false, syncError: null, syncDisabled: false, current: true },
          { id: "d2", name: "Study laptop", platform: "windows", appVersion: "1.2.0", lastSeen: new Date(Date.now() - 3600_000).toISOString(), online: false, lastActivity: "2026-11-23 09:41:00", paused: mockPaused.d2 ?? false, syncError: null, syncDisabled: mockSyncOff.d2 ?? false, current: false },
          { id: "d3", name: "Pixel 8", platform: "android", appVersion: "1.2.0", lastSeen: new Date(Date.now() - 60_000).toISOString(), online: true, lastActivity: "2026-11-23 10:12:00", paused: mockPaused.d3 ?? false, syncError: "can't reach the sync server: timed out", syncDisabled: mockSyncOff.d3 ?? false, current: false },
        ];
        if (!phonePreview()) return linked;
        // On the phone preview this phone is the current device, and one name is long (#144).
        return linked.map((d) => ({ ...d, current: d.id === "d3", name: d.id === "d2" ? "Study laptop in the upstairs bedroom" : d.name }));
      }
      case "sync_device_control":
        if (a.pauseTracking !== null) mockPaused[String(a.id)] = Boolean(a.pauseTracking);
        if (a.syncEnabled !== null) mockSyncOff[String(a.id)] = !a.syncEnabled;
        return null;
      case "sync_remove_device":
        sync.otherDevices = 0;
        return null;
      case "sync_delete_history":
        return 42;
      case "sync_delete_account":
        if (String(a.password).length < 10) throw new Error("Wrong password");
        Object.assign(sync, { signedIn: false, enabled: false, email: null, state: "off", otherDevices: 0 });
        return null;
      case "sync_retention":
        return retention;
      case "sync_set_retention":
        retention = (a.days as number | null) ?? null;
        return retention;
      case "sync_export":
        return "C:/Users/you/Downloads/FocusTrack-export-2026-11-23-1015.json";
      case "sync_rename_device":
        sync.deviceName = String(a.name);
        return null;
      case "get_admin_mode":
        return { elevated: false, enabled: false, needsAdmin: ["Genshin Impact"], needsRepair: false };
      case "enable_admin_mode":
      case "disable_admin_mode":
        return null;
      case "get_study_time":
        return [5400, 21600];
      case "override_limit": {
        const l = limits.find((x) => x.id === a.id);
        if (l) {
          if (l.overridesUsed >= settings.overridesPerDay) throw new Error("You've used all your extensions for today");
          l.extraSecs += 900;
          l.overridesUsed += 1;
        }
        return null;
      }
      case "set_overrides_per_day":
        if (a.count > settings.overridesPerDay) checkLock(a.phrase);
        settings.overridesPerDay = a.count;
        return null;
      case "set_goal_reminder":
        settings.goalReminder = a.time;
        return null;
      case "set_dashboard_layout":
        settings.dashboardLayout = a.layout;
        return null;
      case "get_goals":
        return goals.map((g) => ({ ...g }));
      case "set_goal": {
        const g = args as unknown as GoalStatus;
        const cat = CATEGORIES.find((c) => c.id === g.categoryId) ?? null;
        const base = { ...g, category: cat?.name ?? null, color: cat?.color ?? "#6366f1", label: g.kind === "custom" ? g.title ?? "" : g.title ? `${g.title}` : goalLabel(g.kind, cat?.name ?? null, g.target) };
        if (g.id) goals = goals.map((x) => (x.id === g.id ? { ...x, ...base } : x));
        else goals.push({ ...base, byDevice: [], id: nextGoalId++, current: 0, state: g.kind.startsWith("max") ? "on_track" : "in_progress" });
        return null;
      }
      case "delete_goal":
        goals = goals.filter((g) => g.id !== a.id);
        return null;
      case "get_insights":
        return [
          { tone: "warn", text: "Your youtube.com usage increased by 35% this week (6h 10m vs 4h 34m)." },
          { tone: "good", text: "Your Visual Studio Code usage increased by 28% this week (14h 5m vs 11h)." },
          { tone: "info", text: "You spend most of your computer time between 2 PM and 6 PM." },
          { tone: "info", text: "You spent 8h 10m on entertainment, social media and gaming apps this week." },
          { tone: "good", text: "You completed 6 focus sessions (4h 10m focused) this week. You're on a 2-day focus streak." },
        ];
      case "set_website_tracking":
        settings.websiteTracking = a.enabled;
        return null;
      case "export_csv":
        return `C:\\Users\\you\\Downloads\\focustrack-${a.kind}-${a.from}-to-${a.to}.csv`;
      case "get_settings":
        return { ...settings };
      case "set_paused":
        settings.paused = a.paused;
        return null;
      case "set_idle_threshold":
        settings.idleThresholdSecs = a.secs;
        return null;
      case "set_autostart":
        settings.autostart = a.enabled;
        return null;
      case "set_theme":
        settings.theme = a.theme;
        return null;
      case "delete_data_older_than":
        return 0;
      default:
        return null;
    }
  })();
  return result as T;
}
