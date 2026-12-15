// Mirrors the serde structs in src-tauri/src/{commands,analytics,tracker}.rs

export type TrackingState = "starting" | "active" | "idle" | "locked" | "paused";

export interface LiveStatus {
  state: TrackingState;
  appName: string | null;
  exeName: string | null;
  domain: string | null;
  since: string | null;
  idleSecs: number;
}

export interface DayTotal {
  day: string;
  activeSecs: number;
  idleSecs: number;
}

/** Activity in one calendar month (#30). */
export interface MonthTotal {
  /** YYYY-MM */
  month: string;
  activeSecs: number;
  idleSecs: number;
  /** Days with any active time. */
  activeDays: number;
}

export type CategoryKind = "productive" | "neutral" | "distracting";

export interface AppUsage {
  id: number;
  name: string;
  exeName: string;
  categoryId: number | null;
  category: string;
  color: string;
  kind: CategoryKind;
  secs: number;
  sessions: number;
  /** App rows this row adds up (several: the same app on several platforms). */
  members: number[];
  /** Each device's part, with more than one device. */
  devices: DeviceSecs[];
}

export interface DeviceSecs {
  id: string;
  name: string;
  platform: string;
  secs: number;
}

export interface SiteUsage {
  id: number;
  domain: string;
  categoryId: number | null;
  category: string;
  color: string;
  kind: CategoryKind;
  secs: number;
  sessions: number;
  devices: DeviceSecs[];
}

/** A phone app and the website it is the same service as (#118). */
export interface AppSite {
  package: string;
  domain: string;
}

export type LimitAction = "notify" | "block" | "warn_then_block";

export interface LimitStatus {
  id: number;
  targetType: "app" | "website";
  targetId: number;
  name: string;
  key: string;
  color: string;
  dailyLimitSecs: number;
  warnPct: number;
  action: LimitAction;
  enabled: boolean;
  usedSecs: number;
  extraSecs: number;
  overridesUsed: number;
  /** App limits: exe path ("" if unknown). */
  path: string;
  /** Launcher limits: the folder whose programs this limit also covers. */
  scope: string | null;
  /** "device": this device's usage counts; "all": every synced device's. */
  reach: LimitReach;
  /** With reach "all": the part of usedSecs from other devices. */
  othersSecs: number;
  /** App groups (#6): the group's name. */
  label: string | null;
  /** The group's other apps and websites: they count toward this limit and are blocked with it. */
  members: LimitMember[];
  /** #31: the limit as set (dailyLimitSecs is today's, after a weekday's own limit). */
  baseLimitSecs: number;
  /** Seven optional limits in seconds, Monday first (null: the usual limit). Empty: none. */
  daySecs: (number | null)[];
  /** "week": a budget for Monday to Sunday. */
  period: LimitPeriod;
}

export type LimitPeriod = "day" | "week";

/** An app (exe or Android package) or website in a limit's group. */
export interface LimitMember {
  kind: "app" | "website";
  key: string;
}

export type LimitReach = "device" | "all";

/** Phones: blocking that was on and was switched off outside FocusTrack. */
export interface Protection {
  off: ("apps" | "usage" | "sites")[];
  /** Whether the user wants to be warned about it. */
  reminders: boolean;
}

export interface BrowserStatus {
  serverRunning: boolean;
  port: number;
  browsers: { browser: string; lastSeenSecs: number; connected: boolean }[];
  /** Running browsers without a connected extension: sites aren't blocked there by the extension. */
  unprotected: string[];
  /** Blocking sites in every browser through Windows' hosts file (needs Administrator mode). */
  systemBlocking: { enabled: boolean; elevated: boolean; sites: number; error: string | null; stale: boolean };
}

export type HistoryKind = "apps" | "websites";

export interface CategoryUsage {
  name: string;
  color: string;
  kind: CategoryKind;
  secs: number;
}

export interface Category {
  id: number;
  name: string;
  color: string;
  kind: CategoryKind;
}

export interface Dashboard {
  today: string;
  screenSecs: number;
  activeSecs: number;
  idleSecs: number;
  prevDayActiveSecs: number;
  dailyAvgSecs: number;
  weeklyAvgSecs: number;
  sessionCount: number;
  productiveSecs: number;
  distractingSecs: number;
  topApps: AppUsage[];
  topSites: SiteUsage[];
  siteSecs: number;
  categories: CategoryUsage[];
  week: DayTotal[];
  hourly: number[];
  live: LiveStatus;
  uniqueActiveSecs: number;
  devices: DeviceTotal[];
  devicesUniqueSecs: number;
}

/** One device's screen time (Account & Sync). */
export interface DeviceTotal {
  id: string;
  name: string;
  platform: string;
  activeSecs: number;
  idleSecs: number;
  lastActivity: string | null;
  current: boolean;
}

export interface Report {
  from: string;
  to: string;
  activeSecs: number;
  idleSecs: number;
  dailyAvgSecs: number;
  prevActiveSecs: number;
  weekdayAvgSecs: number;
  weekendAvgSecs: number;
  productiveSecs: number;
  distractingSecs: number;
  peakHour: number | null;
  days: DayTotal[];
  apps: AppUsage[];
  sites: SiteUsage[];
  siteSecs: number;
  categories: CategoryUsage[];
  productivity: DayKinds[];
  focusSecs: number;
  focusSessions: number;
  hourly: number[];
  heatmap: number[][];
  uniqueActiveSecs: number;
  devices: DeviceTotal[];
  devicesUniqueSecs: number;
  /** With several devices: each one's numbers side by side. */
  comparison: DeviceStats[];
}

export interface DeviceStats {
  id: string;
  name: string;
  platform: string;
  current: boolean;
  activeSecs: number;
  idleSecs: number;
  dailyAvgSecs: number;
  weekdayAvgSecs: number;
  weekendAvgSecs: number;
  productiveSecs: number;
  distractingSecs: number;
  topCategory: string | null;
  topApp: string | null;
  lastActivity: string | null;
}

export interface SessionRow {
  id: number;
  appName: string;
  exeName: string;
  category: string;
  color: string;
  day: string;
  start: string;
  end: string;
  secs: number;
}

export type Theme = "system" | "light" | "dark";

export interface Settings {
  paused: boolean;
  idleThresholdSecs: number;
  autostart: boolean;
  theme: Theme;
  dataDir: string;
  notificationsEnabled: boolean;
  /** A motivational quote when something is blocked. */
  showQuotes: boolean;
  /** Timers in Windows' media card. */
  mediaCard: boolean;
  breakReminderMins: number;
  websiteTracking: boolean;
  overridesPerDay: number;
  goalReminder: string;
  dashboardLayout: string;
}

/** Multi-device sync status (Settings → Account & Sync). */
/** Pairing the browser extension (#16). */
export interface PairingStatus {
  code: string | null;
  expiresInSecs: number | null;
  browsers: { id: string; browser: string; paired: string }[];
  /** An unpaired extension tried to connect in the last 10 minutes. */
  unpairedRecently: boolean;
}

/** What quitting FocusTrack would interrupt (#10). */
export interface QuitGuardInfo {
  kind: "session" | "focus_first" | "schedule";
  label: string;
  rule: "allow" | "confirm" | "strict";
  /** Strict: seconds left after asking, or null before asking. */
  waitSecs: number | null;
  phrase: string;
}

/** A focus session interrupted by quitting or closing FocusTrack (#10). */
export interface FocusEvent {
  at: string;
  kind: "quit" | "closed";
  label: string;
}

/** A newer FocusTrack (#20). */
export interface UpdateInfo {
  current: string;
  version: string;
  notes: string | null;
  /** Phones: the APK to download. Computers install in the app. */
  downloadUrl: string | null;
}

export interface SyncStatus {
  signedIn: boolean;
  enabled: boolean;
  email: string | null;
  server: string | null;
  deviceId: string;
  deviceName: string;
  state: "off" | "idle" | "syncing" | "error" | "signed_out";
  lastSync: string | null;
  lastError: string | null;
  pending: number;
  otherDevices: number;
}

export interface SyncDevice {
  id: string;
  name: string;
  platform: string;
  appVersion: string;
  /** Last time it talked to the server (≈ last sync). */
  lastSeen: string | null;
  online: boolean;
  lastActivity: string | null;
  paused: boolean;
  syncError: string | null;
  /** Sync was turned off for it from another device. */
  syncDisabled: boolean;
  current: boolean;
}

export interface AdminMode {
  elevated: boolean;
  enabled: boolean;
  needsAdmin: string[];
  /** The start-up task is from an older version (held back on battery) and needs replacing. */
  needsRepair: boolean;
}

export interface DayKinds {
  day: string;
  productiveSecs: number;
  neutralSecs: number;
  distractingSecs: number;
}

export interface InstalledApp {
  exeName: string;
  name: string;
  path: string;
}

export interface FocusPlan {
  label: string;
  focusMins: number;
  breakMins: number;
  longBreakMins: number;
  rounds: number;
  profileId: number | null;
  mode: "focus" | "study";
  subject: string | null;
  goalText: string | null;
  goalId: number | null;
  /** Study task (#102). */
  task: string | null;
  taskTitle: string | null;
}

export interface Challenge {
  id: string;
  track: string;
  item: string;
  title: string;
  difficulty: string;
  topics: string[];
  url: string;
  start: string;
  end: string | null;
  limitMins: number;
  outcome: "running" | "accepted" | "not_accepted" | "timed_out" | "given_up";
  verified: boolean;
  /** The device it runs on. */
  device: string;
  /** LeetCode's last result while it runs. */
  last: string | null;
  /** What solving it opens. */
  unlock: { kind: "app" | "site"; key: string; name: string } | null;
}

export interface Problem {
  id: string;
  title: string;
  difficulty: string;
  topics: string[];
  own: boolean;
  deleted: boolean;
  attempts: number;
  solved: boolean;
}

export interface UnlockConfig {
  enabled: boolean;
  /** Any of these, easiest first: "easy" | "medium" | "hard". */
  difficulties: string[];
  topic: string;
  perDay: number;
}

export interface UnlockStatus {
  config: UnlockConfig;
  /** A FocusTrack browser extension is connected. */
  extension: boolean;
  /** The extension can read LeetCode results. */
  checker: boolean;
  left: number | null;
  reason: string | null;
}

export interface ChallengeData {
  tracks: { id: string; name: string; topics: string[]; count: number }[];
  active: Challenge | null;
  history: Challenge[];
}

export interface StudySubject {
  id: string;
  name: string;
  color: string;
  icon: string;
  weeklyGoalMins: number | null;
  archived: boolean;
  aliases: string[];
  deleted: boolean;
  todaySecs: number;
  weekSecs: number;
  totalSecs: number;
}

export interface StudyTask {
  id: string;
  subjectId: string | null;
  title: string;
  due: string | null;
  notes: string;
  doneAt: string | null;
  deleted: boolean;
  totalSecs: number;
}

export interface StudyEntry {
  id: string;
  start: string;
  end: string;
  subjectId: string | null;
  taskId: string | null;
  note: string;
  deleted: boolean;
  /** Without what was tracked already or overlaps another entry. */
  countedSecs: number;
}

export interface StudyData {
  subjects: StudySubject[];
  tasks: StudyTask[];
  entries: StudyEntry[];
  todaySecs: number;
  weekSecs: number;
  weekTrackedSecs: number;
  weekManualSecs: number;
  streakDays: number;
  bestStreak: number;
  days: { day: string; trackedSecs: number; manualSecs: number }[];
}

export interface FocusStatus {
  label: string;
  mode: "focus" | "study";
  subject: string | null;
  goalText: string | null;
  phase: "focus" | "break";
  round: number;
  rounds: number;
  startedAt: string;
  endsAt: string;
  planEndsAt: string;
  remainingSecs: number;
  totalSecs: number;
  profileName: string | null;
  blocking: boolean;
  preview: BlockPreview | null;
  endEarly: EndEarly;
  stopWaitSecs: number | null;
  plan: FocusPlan;
  /** Running on several devices. */
  run: FocusRun | null;
  paused: boolean;
  canPause: boolean;
}

export interface FocusRun {
  id: string;
  /** Started on another device (which keeps it in the history). */
  joined: boolean;
  /** Name of the device that started it. */
  origin: string;
  /** Device IDs taking part; "*" = all. */
  devices: string[];
}

/** Focus first: distracting apps and sites are blocked each day until the productive time is done. */
export interface FocusFirstConfig {
  enabled: boolean;
  mins: number;
  profile: string | null;
  weekdaysOnly: boolean;
  skippedDay: string | null;
  /** The devices it applies on (sync IDs); empty: every device. */
  devices: string[];
}

/** #34: progress. */
export interface Streak {
  kind: "focus" | "limits";
  days: number;
  best: number;
  available: boolean;
  /** The last 21 days, oldest first (the last is today): did each qualify? */
  recent: boolean[];
}

export interface Achievement {
  id: string;
  title: string;
  detail: string;
  earned: boolean;
  /** 0 to 1 */
  progress: number;
}

export interface WeekReview {
  from: string;
  to: string;
  partial: boolean;
  activeSecs: number;
  prevActiveSecs: number;
  productiveSecs: number;
  prevProductiveSecs: number;
  distractingSecs: number;
  prevDistractingSecs: number;
  focusSecs: number;
  focusSessions: number;
  urgesResisted: number;
  urges: number;
  bestDay: [string, number] | null;
  changes: { name: string; secs: number; prevSecs: number; pct: number }[];
  goalMins: number | null;
}

export interface ProgressData {
  streaks: Streak[];
  achievements: Achievement[];
  thisWeek: WeekReview;
  lastWeek: WeekReview;
}

/** #32: the breathing pause before distracting apps and sites. */
export interface PauseConfig {
  enabled: boolean;
  secs: number;
  allowMins: number;
}

export interface PauseRequest {
  key: string;
  name: string;
  secs: number;
  allowMins: number;
  /** Urges so far today. */
  today: number;
}

export interface UrgeSummary {
  blocked: number;
  resisted: number;
  opened: number;
  top: { name: string; kind: "app" | "site"; count: number }[];
  days: [string, number][];
}

/** #31: block with a profile at set times. */
export interface Schedule {
  id: string;
  name: string;
  /** "HH:MM" */
  start: string;
  /** "HH:MM"; earlier than start: ends the next morning. */
  end: string;
  /** Seven days, Monday first: the days it starts on. */
  days: boolean[];
  /** Blocking profile's record ID. */
  profile: string | null;
  enabled: boolean;
}

export interface ScheduleStatus {
  schedules: Schedule[];
  active: { id: string; name: string; until: string; profileId: number; profileName: string } | null;
  profiles: { uuid: string; name: string }[];
}

export interface FocusFirstStatus {
  config: FocusFirstConfig;
  profileId: number | null;
  profileName: string | null;
  /** Productive time today, all devices. */
  productiveSecs: number;
  targetSecs: number;
  appliesToday: boolean;
  skippedToday: boolean;
  blocking: boolean;
}

export interface FocusRecord {
  id: number;
  label: string;
  mode: "focus" | "study";
  subject: string | null;
  goalText: string | null;
  goalId: number | null;
  day: string;
  start: string;
  end: string | null;
  plannedSecs: number;
  actualSecs: number;
  completed: boolean;
  /** This stretch ended in a pause. */
  paused: boolean;
}

export interface FocusOverview {
  active: FocusStatus | null;
  todaySecs: number;
  todaySessions: number;
  weekSecs: number;
  weekSessions: number;
  streakDays: number;
  history: FocusRecord[];
  stopPhrase: string;
}

export type GoalKind = "max_screen" | "min_category" | "max_category" | "min_focus_sessions" | "custom";

export interface GoalStatus {
  id: number;
  kind: GoalKind;
  categoryId: number | null;
  category: string | null;
  color: string;
  target: number;
  title: string | null;
  enabled: boolean;
  current: number;
  state: "achieved" | "in_progress" | "on_track" | "exceeded";
  label: string;
  /** With several synced devices: each device's part of `current`. */
  byDevice: { id: string; name: string; current: number }[];
}

export interface Insight {
  tone: "good" | "warn" | "info";
  text: string;
}

export type EndEarly = "allow" | "confirm" | "strict";

export interface Profile {
  id: number | null;
  name: string;
  mode: "block" | "allow_only";
  categories: string[];
  apps: string[];
  sites: string[];
  unblockOnBreaks: boolean;
  endEarly: EndEarly;
  builtin: boolean;
}

export interface AppRef {
  name: string;
  exeName: string;
  category: string;
  /** Full path when known; identifies generic exes and launcher folders. */
  path: string | null;
}

export interface BlockPreview {
  mode: "block" | "allow_only";
  blockedApps: AppRef[];
  blockedSites: string[];
  allowedApps: AppRef[];
  allowedSites: string[];
}

export interface Note {
  id: number;
  notebook: string;
  title: string;
  body: string;
  focusSessionId: number | null;
  sessionLabel: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Notebook {
  name: string;
  count: number;
  updatedAt: string;
}

export interface Resource {
  id: number;
  title: string;
  url: string;
  subject: string | null;
}
