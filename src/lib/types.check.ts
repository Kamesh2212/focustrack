// Checks the UI's types (types.ts) against the ones generated from the Rust
// structs the commands answer with (bindings/, written by `cargo test`).
// tsc fails here when they drift apart: a field added, renamed or removed in
// Rust, a different type, or a field that can be null in Rust but not here.
// types.ts may still be narrower, e.g. a union of the strings Rust sends.

import type * as UI from "./types";
import type { Achievement as GAchievement } from "./bindings/Achievement";
import type { AdminMode as GAdminMode } from "./bindings/AdminMode";
import type { AppRef as GAppRef } from "./bindings/AppRef";
import type { AppUsage as GAppUsage } from "./bindings/AppUsage";
import type { BlockPreview as GBlockPreview } from "./bindings/BlockPreview";
import type { AppSite as GAppSite } from "./bindings/AppSite";
import type { BrowserStatus as GBrowserStatus } from "./bindings/BrowserStatus";
import type { Category as GCategory } from "./bindings/Category";
import type { CategoryUsage as GCategoryUsage } from "./bindings/CategoryUsage";
import type { Challenge as GChallenge } from "./bindings/Challenge";
import type { ChallengeData as GChallengeData } from "./bindings/ChallengeData";
import type { Dashboard as GDashboard } from "./bindings/Dashboard";
import type { DayKinds as GDayKinds } from "./bindings/DayKinds";
import type { DayTotal as GDayTotal } from "./bindings/DayTotal";
import type { DeviceSecs as GDeviceSecs } from "./bindings/DeviceSecs";
import type { DeviceStats as GDeviceStats } from "./bindings/DeviceStats";
import type { DeviceTotal as GDeviceTotal } from "./bindings/DeviceTotal";
import type { FocusEvent as GFocusEvent } from "./bindings/FocusEvent";
import type { FocusFirstConfig as GFocusFirstConfig } from "./bindings/FocusFirstConfig";
import type { FocusFirstStatus as GFocusFirstStatus } from "./bindings/FocusFirstStatus";
import type { FocusOverview as GFocusOverview } from "./bindings/FocusOverview";
import type { FocusPlan as GFocusPlan } from "./bindings/FocusPlan";
import type { FocusRecord as GFocusRecord } from "./bindings/FocusRecord";
import type { FocusStatus as GFocusStatus } from "./bindings/FocusStatus";
import type { GoalStatus as GGoalStatus } from "./bindings/GoalStatus";
import type { Insight as GInsight } from "./bindings/Insight";
import type { InstalledApp as GInstalledApp } from "./bindings/InstalledApp";
import type { LimitMember as GLimitMember } from "./bindings/LimitMember";
import type { LimitStatus as GLimitStatus } from "./bindings/LimitStatus";
import type { LiveStatus as GLiveStatus } from "./bindings/LiveStatus";
import type { MonthTotal as GMonthTotal } from "./bindings/MonthTotal";
import type { Note as GNote } from "./bindings/Note";
import type { Notebook as GNotebook } from "./bindings/Notebook";
import type { PairingStatus as GPairingStatus } from "./bindings/PairingStatus";
import type { PauseConfig as GPauseConfig } from "./bindings/PauseConfig";
import type { Problem as GProblem } from "./bindings/Problem";
import type { Profile as GProfile } from "./bindings/Profile";
import type { ProgressData as GProgressData } from "./bindings/ProgressData";
import type { QuitGuardInfo as GQuitGuardInfo } from "./bindings/QuitGuardInfo";
import type { Report as GReport } from "./bindings/Report";
import type { Resource as GResource } from "./bindings/Resource";
import type { Schedule as GSchedule } from "./bindings/Schedule";
import type { ScheduleStatus as GScheduleStatus } from "./bindings/ScheduleStatus";
import type { SessionRow as GSessionRow } from "./bindings/SessionRow";
import type { Settings as GSettings } from "./bindings/Settings";
import type { SiteUsage as GSiteUsage } from "./bindings/SiteUsage";
import type { Streak as GStreak } from "./bindings/Streak";
import type { StudyData as GStudyData } from "./bindings/StudyData";
import type { StudyEntryInfo as GStudyEntry } from "./bindings/StudyEntryInfo";
import type { StudySubjectInfo as GStudySubject } from "./bindings/StudySubjectInfo";
import type { StudyTaskInfo as GStudyTask } from "./bindings/StudyTaskInfo";
import type { SyncDevice as GSyncDevice } from "./bindings/SyncDevice";
import type { SyncStatus as GSyncStatus } from "./bindings/SyncStatus";
import type { UnlockConfig as GUnlockConfig } from "./bindings/UnlockConfig";
import type { UnlockStatus as GUnlockStatus } from "./bindings/UnlockStatus";
import type { UpdateInfo as GUpdateInfo } from "./bindings/UpdateInfo";
import type { UrgeSummary as GUrgeSummary } from "./bindings/UrgeSummary";
import type { WeekReview as GWeekReview } from "./bindings/WeekReview";

type Keys<T> = keyof T & string;
/**
 * Each field: the UI's type fits Rust's, and is nullable when Rust's is. A
 * field the UI marks optional is fine: the UI copes when it's missing.
 */
type FieldsFit<Ui, Rs> = {
  [K in Keys<Rs> & Keys<Ui>]: [Exclude<Ui[K], undefined>] extends [Rs[K]]
    ? null extends Rs[K]
      ? null extends Ui[K]
        ? true
        : `${K} can be null`
      : true
    : `${K} has a different type`;
}[Keys<Rs> & Keys<Ui>];
type Matches<Ui, Rs> =
  Exclude<Keys<Rs>, Keys<Ui>> extends never
    ? Exclude<Keys<Ui>, Keys<Rs>> extends never
      ? Exclude<FieldsFit<Ui, Rs>, true> extends never
        ? true
        : Exclude<FieldsFit<Ui, Rs>, true>
      : `not in Rust: ${Exclude<Keys<Ui>, Keys<Rs>>}`
    : `missing here: ${Exclude<Keys<Rs>, Keys<Ui>>}`;
type Check<T extends true> = T;

export type TypesMatchRust = [
  Check<Matches<UI.Achievement, GAchievement>>,
  Check<Matches<UI.AdminMode, GAdminMode>>,
  Check<Matches<UI.AppRef, GAppRef>>,
  Check<Matches<UI.AppUsage, GAppUsage>>,
  Check<Matches<UI.BlockPreview, GBlockPreview>>,
  Check<Matches<UI.AppSite, GAppSite>>,
  Check<Matches<UI.BrowserStatus, GBrowserStatus>>,
  Check<Matches<UI.Category, GCategory>>,
  Check<Matches<UI.CategoryUsage, GCategoryUsage>>,
  Check<Matches<UI.Challenge, GChallenge>>,
  Check<Matches<UI.ChallengeData, GChallengeData>>,
  Check<Matches<UI.Dashboard, GDashboard>>,
  Check<Matches<UI.DayKinds, GDayKinds>>,
  Check<Matches<UI.DayTotal, GDayTotal>>,
  Check<Matches<UI.DeviceSecs, GDeviceSecs>>,
  Check<Matches<UI.DeviceStats, GDeviceStats>>,
  Check<Matches<UI.DeviceTotal, GDeviceTotal>>,
  Check<Matches<UI.FocusEvent, GFocusEvent>>,
  Check<Matches<UI.FocusFirstConfig, GFocusFirstConfig>>,
  Check<Matches<UI.FocusFirstStatus, GFocusFirstStatus>>,
  Check<Matches<UI.FocusOverview, GFocusOverview>>,
  Check<Matches<UI.FocusPlan, GFocusPlan>>,
  Check<Matches<UI.FocusRecord, GFocusRecord>>,
  Check<Matches<UI.FocusStatus, GFocusStatus>>,
  Check<Matches<UI.GoalStatus, GGoalStatus>>,
  Check<Matches<UI.Insight, GInsight>>,
  Check<Matches<UI.InstalledApp, GInstalledApp>>,
  Check<Matches<UI.LimitMember, GLimitMember>>,
  Check<Matches<UI.LimitStatus, GLimitStatus>>,
  Check<Matches<UI.LiveStatus, GLiveStatus>>,
  Check<Matches<UI.MonthTotal, GMonthTotal>>,
  Check<Matches<UI.Note, GNote>>,
  Check<Matches<UI.Notebook, GNotebook>>,
  Check<Matches<UI.PairingStatus, GPairingStatus>>,
  Check<Matches<UI.PauseConfig, GPauseConfig>>,
  Check<Matches<UI.Problem, GProblem>>,
  Check<Matches<UI.Profile, GProfile>>,
  Check<Matches<UI.ProgressData, GProgressData>>,
  Check<Matches<UI.QuitGuardInfo, GQuitGuardInfo>>,
  Check<Matches<UI.Report, GReport>>,
  Check<Matches<UI.Resource, GResource>>,
  Check<Matches<UI.Schedule, GSchedule>>,
  Check<Matches<UI.ScheduleStatus, GScheduleStatus>>,
  Check<Matches<UI.SessionRow, GSessionRow>>,
  Check<Matches<UI.Settings, GSettings>>,
  Check<Matches<UI.SiteUsage, GSiteUsage>>,
  Check<Matches<UI.Streak, GStreak>>,
  Check<Matches<UI.StudyData, GStudyData>>,
  Check<Matches<UI.StudyEntry, GStudyEntry>>,
  Check<Matches<UI.StudySubject, GStudySubject>>,
  Check<Matches<UI.StudyTask, GStudyTask>>,
  Check<Matches<UI.SyncDevice, GSyncDevice>>,
  Check<Matches<UI.SyncStatus, GSyncStatus>>,
  Check<Matches<UI.UnlockConfig, GUnlockConfig>>,
  Check<Matches<UI.UnlockStatus, GUnlockStatus>>,
  Check<Matches<UI.UpdateInfo, GUpdateInfo>>,
  Check<Matches<UI.UrgeSummary, GUrgeSummary>>,
  Check<Matches<UI.WeekReview, GWeekReview>>,
];
