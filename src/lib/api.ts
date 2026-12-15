import { Channel, invoke } from "@tauri-apps/api/core";
import type { UnlockConfig, UnlockStatus, Challenge, ChallengeData, StudyData, StudySubject, StudyTask, StudyEntry, ProgressData, PauseConfig, PauseRequest, UrgeSummary, Schedule, ScheduleStatus, LimitPeriod, MonthTotal, PairingStatus, QuitGuardInfo, FocusEvent, LimitMember, UpdateInfo,
  AdminMode,
  AppSite,
  AppUsage,
  BrowserStatus,
  Category,
  Dashboard,
  FocusFirstConfig,
  FocusFirstStatus,
  FocusOverview,
  FocusPlan,
  FocusStatus,
  GoalKind,
  GoalStatus,
  HistoryKind,
  Insight,
  InstalledApp,
  BlockPreview,
  LimitAction,
  Note,
  Notebook,
  Profile,
  Protection,
  Resource,
  DeviceTotal,
  LimitReach,
  LimitStatus,
  LiveStatus,
  Report,
  SessionRow,
  Settings,
  SiteUsage,
  SyncDevice,
  SyncStatus,
  Theme,
} from "./types";
import type { StudySubject as SavedStudySubject } from "./bindings/StudySubject";
import type { StudyTask as SavedStudyTask } from "./bindings/StudyTask";
import type { StudyEntry as SavedStudyEntry } from "./bindings/StudyEntry";
import type { SavedProblem } from "./bindings/SavedProblem";
import type { ProblemSearch } from "./bindings/ProblemSearch";

/** True inside the Tauri webview; false in a plain browser (`npm run dev`). */
export const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

/** What kind of failure a command reported (`cmd_error.rs`). */
export type ErrorCode = "invalid" | "database" | "failed";

/** A command's failure: `message` is for the user, `code` for the code. */
export class CommandError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "CommandError";
  }

  /** `String(e)` shows just the message, like the old plain-text errors. */
  override toString() {
    return this.message;
  }
}

/** The backend answers `{ code, message }`; anything else is kept as its text. */
export function toCommandError(e: unknown): CommandError {
  if (e && typeof e === "object" && "message" in e && typeof e.message === "string") {
    const code = "code" in e && (e.code === "invalid" || e.code === "database") ? e.code : "failed";
    return new CommandError(code, e.message);
  }
  return new CommandError("failed", String(e));
}

function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  // Sample data for UI work in a plain browser: loaded only there, so the
  // app's own bundle doesn't carry it.
  if (!isTauri) return import("./mock").then((m) => m.mock<T>(cmd, args ?? {}));
  return invoke<T>(cmd, args).catch((e: unknown) => {
    throw toCommandError(e);
  });
}

export const api = {
  /** `device`: "all", "desktop", "mobile" or a device id. */
  dashboard: (device = "all") => call<Dashboard>("get_dashboard", { device }),
  liveStatus: () => call<LiveStatus>("get_live_status"),
  /** `combine`: the same app on several platforms is one row, with each device's part. */
  apps: (from: string, to: string, opts: { combine?: boolean; device?: string } = {}) =>
    call<AppUsage[]>("get_apps", { from, to, combine: opts.combine ?? false, device: opts.device ?? null }),
  devices: (from: string, to: string) => call<DeviceTotal[]>("get_devices", { from, to }),
  categories: () => call<Category[]>("get_categories"),
  setAppCategory: (appId: number, categoryId: number | null) =>
    call<void>("set_app_category", { appId, categoryId }),
  renameApp: (appId: number, name: string) => call<void>("rename_app", { appId, name }),
  report: (from: string, to: string, device = "all") => call<Report>("get_report", { from, to, device }),
  /** #30: the last 12 months, oldest first (from the first month with any activity). */
  monthly: (device = "all") => call<MonthTotal[]>("get_monthly", { device }),
  history: (from: string, to: string, search: string, kind: HistoryKind, limit = 500) =>
    call<SessionRow[]>("get_history", { from, to, search, limit, kind }),
  exportCsv: (from: string, to: string, search: string, kind: HistoryKind) =>
    call<string>("export_csv", { from, to, search, kind }),
  websites: (from: string, to: string, device?: string) => call<SiteUsage[]>("get_websites", { from, to, device: device ?? null }),
  appSites: () => call<AppSite[]>("get_app_sites"),
  setWebsiteCategory: (websiteId: number, categoryId: number | null) =>
    call<void>("set_website_category", { websiteId, categoryId }),
  browserStatus: () => call<BrowserStatus>("get_browser_status"),
  limits: () => call<LimitStatus[]>("get_limits"),
  setLimit: (
    l: {
      targetType: "app" | "website";
      targetId: number;
      dailyLimitSecs: number;
      warnPct: number;
      action: LimitAction;
      enabled: boolean;
      reach: LimitReach;
      label?: string | null;
      members?: LimitMember[];
      daySecs?: (number | null)[];
      period?: LimitPeriod;
    },
    phrase?: string,
  ) =>
    call<void>("set_limit", {
      ...l,
      label: l.label ?? null,
      members: l.members ?? null,
      daySecs: l.daySecs ?? null,
      period: l.period ?? null,
      phrase: phrase ?? null,
    }),
  overrideLimit: (id: number) => call<void>("override_limit", { id }),
  setOverridesPerDay: (count: number, phrase?: string) => call<void>("set_overrides_per_day", { count, phrase: phrase ?? null }),
  setGoalReminder: (time: string) => call<void>("set_goal_reminder", { time }),
  setDashboardLayout: (layout: string) => call<void>("set_dashboard_layout", { layout }),
  deleteLimit: (id: number, phrase?: string) => call<void>("delete_limit", { id, phrase: phrase ?? null }),
  /** Refused without the stop phrase while a limit is used up. */
  checkLimitLock: (phrase?: string) => call<void>("check_limit_lock", { phrase: phrase ?? null }),
  setNotificationsEnabled: (enabled: boolean) => call<void>("set_notifications_enabled", { enabled }),
  setMediaCard: (enabled: boolean) => call<void>("set_media_card", { enabled }),
  setShowQuotes: (enabled: boolean) => call<void>("set_show_quotes", { enabled }),
  setSystemSiteBlocking: (enabled: boolean) => call<void>("set_system_site_blocking", { enabled }),
  clearSiteBlocks: () => call<void>("clear_site_blocks"),
  setBreakReminder: (mins: number) => call<void>("set_break_reminder", { mins }),
  setWebsiteTracking: (enabled: boolean) => call<void>("set_website_tracking", { enabled }),
  testNotification: () => call<void>("send_test_notification"),
  installedApps: () => call<InstalledApp[]>("get_installed_apps"),
  ensureApp: (a: InstalledApp) => call<number>("ensure_app", { exeName: a.exeName, name: a.name, path: a.path }),
  focus: (mode?: "focus" | "study") => call<FocusOverview>("get_focus", { mode: mode ?? null }),
  /** `devices`: other devices to run it on too (IDs, or "*" for all). */
  startFocus: (plan: FocusPlan, devices: string[] = []) => call<FocusStatus>("start_focus", { plan, devices }),
  stopFocus: (phrase?: string) => call<void>("stop_focus", { phrase: phrase ?? null }),
  requestStopFocus: () => call<number>("request_stop_focus"),
  previewProfile: (profileId: number) => call<BlockPreview>("preview_profile", { profileId }),
  profiles: () => call<Profile[]>("get_profiles"),
  focusFirst: () => call<FocusFirstStatus>("get_focus_first"),
  /** Study: subjects, tasks and time added by hand (#101, #102, #104). */
  study: () => call<StudyData>("get_study"),
  saveSubject: (subject: Partial<StudySubject>) => call<SavedStudySubject>("save_study_subject", { subject }),
  saveTask: (task: Partial<StudyTask>) => call<SavedStudyTask>("save_study_task", { task }),
  saveEntry: (entry: Partial<StudyEntry>) => call<SavedStudyEntry>("save_study_entry", { entry }),
  deleteStudy: (kind: "subject" | "task" | "entry", id: string) => call<void>("delete_study_item", { kind, id }),
  /** Timed challenges (#107): computers only. */
  challenges: () => call<ChallengeData>("get_challenges"),
  /** The challenge running on this computer, for the timer pop-up (cheap; doesn't end late ones). */
  runningChallenge: () => call<Challenge | null>("get_running_challenge"),
  findProblems: (choice: { track: string; difficulties: string[]; topic: string }, text: string) =>
    call<ProblemSearch>("find_problems", { choice, text }),
  addProblem: (link: string, difficulty: string) => call<SavedProblem>("add_problem", { link, difficulty }),
  removeProblem: (id: string) => call<void>("remove_problem", { id }),
  swapChallenge: (id: string) => call<Challenge>("swap_challenge", { id }),
  unlock: () => call<UnlockStatus>("get_unlock"),
  setUnlock: (config: UnlockConfig, phrase?: string) => call<UnlockStatus>("set_unlock", { config, phrase: phrase ?? null }),
  /** `difficulties`: any of these; empty for any difficulty. */
  startChallenge: (choice: { track: string; item: string | null; difficulties: string[]; topic: string | null; limitMins: number }) =>
    call<Challenge>("start_challenge", { choice }),
  finishChallenge: (id: string, outcome: "accepted" | "not_accepted" | "given_up") => call<Challenge>("finish_challenge", { id, outcome }),
  /** Pausing a session (#103). */
  pauseFocus: () => call<void>("pause_focus"),
  unpauseFocus: () => call<void>("unpause_focus"),
  /** #34: streaks, achievements and the weekly review. */
  progress: () => call<ProgressData>("get_progress"),
  setWeekGoal: (week: string, mins: number | null) => call<void>("set_week_goal", { week, mins }),
  /** #32: the pause before distractions, and urges. */
  pauseConfig: () => call<PauseConfig>("get_pause"),
  setPause: (config: PauseConfig) => call<PauseConfig>("set_pause", { config }),
  pauseStatus: () => call<PauseRequest | null>("pause_status"),
  pauseAnswer: (open: boolean) => call<void>("pause_answer", { open }),
  urges: (from: string, to: string) => call<UrgeSummary>("get_urges", { from, to }),
  /** #31: schedules (bedtime, school hours). Changing one that's blocking takes the phrase. */
  schedules: () => call<ScheduleStatus>("get_schedules"),
  setSchedules: (schedules: Schedule[], phrase?: string) =>
    call<ScheduleStatus>("set_schedules", { schedules, phrase: phrase ?? null }),
  setFocusFirst: (config: FocusFirstConfig, profileId: number | null, phrase?: string) =>
    call<FocusFirstStatus>("set_focus_first", { config, profileId, phrase: phrase ?? null }),
  skipFocusFirst: (phrase: string) => call<FocusFirstStatus>("skip_focus_first", { phrase }),
  saveProfile: (profile: Profile) => call<number>("save_profile", { profile }),
  deleteProfile: (id: number) => call<void>("delete_profile", { id }),
  notebooks: () => call<Notebook[]>("get_notebooks"),
  notes: (notebook?: string | null, search?: string) => call<Note[]>("get_notes", { notebook: notebook ?? null, search: search ?? null }),
  createNote: (notebook: string, title: string, body: string) => call<Note>("create_note", { notebook, title, body }),
  updateNote: (id: number, notebook: string, title: string, body: string) => call<Note>("update_note", { id, notebook, title, body }),
  deleteNote: (id: number) => call<void>("delete_note", { id }),
  resources: () => call<Resource[]>("get_resources"),
  addResource: (title: string, url: string, subject: string | null) => call<void>("add_resource", { title, url, subject }),
  deleteResource: (id: number) => call<void>("delete_resource", { id }),
  openUrl: (url: string) => call<void>("open_url", { url }),
  /** Desktop: the always-on-top timer, with the main window minimized. */
  showMiniTimer: () => call<void>("show_mini_timer"),
  /** #125: the sign-in / create-account window (desktop only). */
  showAccountWindow: () => call<void>("show_account_window"),
  closeAccountWindow: () => call<void>("close_account_window"),
  logUiError: (place: string, message: string) => call<void>("log_ui_error", { place, message }),
  /** #16: pairing the browser extension. */
  pairingStatus: () => call<PairingStatus>("pairing_status"),
  startPairing: () => call<PairingStatus>("start_pairing"),
  unpairBrowser: (id: string) => call<void>("unpair_browser", { id }),
  /** #10: what quitting would interrupt (null: nothing), and quitting on purpose. */
  quitStatus: () => call<QuitGuardInfo | null>("quit_status"),
  requestQuit: () => call<number>("request_quit"),
  confirmQuit: (phrase: string | null) => call<void>("confirm_quit", { phrase }),
  focusEvents: () => call<FocusEvent[]>("get_focus_events"),
  /** A newer FocusTrack, or null when up to date (#20). */
  checkUpdate: () => call<UpdateInfo | null>("check_update"),
  /**
   * Computers: download, verify, install and restart. Phones: download the APK,
   * check it and open Android's installer; `onProgress` gets the percent.
   */
  installUpdate: (onProgress: (percent: number) => void = () => {}) =>
    call<void>("install_update", {
      // The browser preview's sample data has no channels.
      onProgress: isTauri ? new Channel<{ percent: number }>((m) => onProgress(m.percent)) : onProgress,
    }),
  studyTime: () => call<[number, number]>("get_study_time"),
  adminMode: () => call<AdminMode>("get_admin_mode"),
  showMainWindow: () => call<void>("show_main_window"),
  enableAdminMode: () => call<void>("enable_admin_mode"),
  disableAdminMode: () => call<void>("disable_admin_mode"),
  /** "windows" | "android" | … */
  platform: () => call<string>("get_platform"),
  insets: () => call<{ top: number; bottom: number }>("get_insets"),
  phoneUsageAccess: () => call<boolean>("phone_usage_access"),
  /** Phones: whether app blocking is on, and the settings screen to turn it on (#69). */
  phoneBlocking: () => call<boolean>("phone_blocking"),
  /** Phones: the app blocker switched on, actually running, and whether FocusTrack may restart it. */
  phoneBlockingStatus: () =>
    call<{ enabled: boolean; running: boolean; canRepair: boolean; xiaomi: boolean; hideRecents: boolean }>("phone_blocking_status"),
  /** Phones: keep FocusTrack out of Recents while app blocking is on. */
  setPhoneHideRecents: (enabled: boolean) => call<void>("set_phone_hide_recents", { enabled }),
  /** Phones: the Autostart screen (Xiaomi), else App info. */
  openAutostart: () => call<void>("open_autostart"),
  repairPhoneBlocking: () => call<boolean>("repair_phone_blocking"),
  openPhoneBlocking: () => call<void>("open_phone_blocking"),
  openAppInfo: () => call<void>("open_app_info"),
  /** Phones: asks for notification permission once (the "focus is on" notification). */
  ensurePhoneNotifications: () => call<void>("ensure_phone_notifications"),
  /** Phones: website blocking through a DNS-only VPN. */
  /** Phones: blocking that was switched off outside FocusTrack, and whether to warn. */
  phoneProtection: () => call<Protection>("phone_protection"),
  setPhoneProtectionReminders: (enabled: boolean) => call<void>("set_phone_protection_reminders", { enabled }),
  phoneSiteBlocking: () => call<{ enabled: boolean; running: boolean }>("phone_site_blocking"),
  setPhoneSiteBlocking: (enabled: boolean) => call<boolean>("set_phone_site_blocking", { enabled }),
  openUsageAccess: () => call<void>("open_usage_access"),
  /** New sessions imported, or null without usage access. */
  importPhoneUsage: () => call<number | null>("import_phone_usage"),
  syncStatus: () => call<SyncStatus>("sync_status"),
  /** Returns the recovery key, to show once. */
  syncSignUp: (server: string, email: string, password: string, deviceName: string) =>
    call<string>("sync_sign_up", { server, email, password, deviceName }),
  syncSignIn: (server: string, email: string, password: string, deviceName: string) =>
    call<void>("sync_sign_in", { server, email, password, deviceName }),
  syncSignOut: () => call<void>("sync_sign_out"),
  syncNow: () => call<void>("sync_now"),
  syncSetEnabled: (enabled: boolean) => call<void>("sync_set_enabled", { enabled }),
  syncDevices: () => call<SyncDevice[]>("sync_devices"),
  syncRemoveDevice: (id: string) => call<void>("sync_remove_device", { id }),
  syncRenameDevice: (name: string) => call<void>("sync_rename_device", { name }),
  /** Deletes synced history everywhere; `before` = "YYYY-MM-DD" or null for all. Returns records removed. */
  syncDeleteHistory: (before: string | null, device: string | null) => call<number>("sync_delete_history", { before, device }),
  syncDeleteAccount: (password: string) => call<void>("sync_delete_account", { password }),
  syncRetention: () => call<number | null>("sync_retention"),
  syncSetRetention: (days: number | null) => call<number | null>("sync_set_retention", { days }),
  /** Writes a decrypted JSON export to Downloads; returns its path. */
  syncExport: () => call<string>("sync_export"),
  /** Pause tracking / turn sync off on a device (this one or another). */
  syncDeviceControl: (id: string, pauseTracking: boolean | null, syncEnabled: boolean | null) =>
    call<void>("sync_device_control", { id, pauseTracking, syncEnabled }),
  toggleGoal: (id: number) => call<boolean>("toggle_goal", { id }),
  goals: () => call<GoalStatus[]>("get_goals"),
  setGoal: (g: { id: number | null; kind: GoalKind; categoryId: number | null; target: number; enabled: boolean; title: string | null }) =>
    call<void>("set_goal", g),
  deleteGoal: (id: number) => call<void>("delete_goal", { id }),
  insights: () => call<Insight[]>("get_insights"),
  settings: () => call<Settings>("get_settings"),
  setPaused: (paused: boolean) => call<void>("set_paused", { paused }),
  setIdleThreshold: (secs: number) => call<void>("set_idle_threshold", { secs }),
  setAutostart: (enabled: boolean) => call<void>("set_autostart", { enabled }),
  setTheme: (theme: Theme) => call<void>("set_theme", { theme }),
  deleteAllData: (phrase?: string) => call<void>("delete_all_data", { phrase: phrase ?? null }),
  deleteOlderThan: (days: number) => call<number>("delete_data_older_than", { days }),
};
