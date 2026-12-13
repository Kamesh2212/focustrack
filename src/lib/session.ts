import { openPage } from "./nav";
import type { BlockPreview, FocusPlan, GoalStatus, Profile, StudyTask } from "./types";

export type SessionMode = "focus" | "study";

/** A session's length: rounds of focus with breaks between them. */
export type Timing = Pick<FocusPlan, "focusMins" | "breakMins" | "longBreakMins" | "rounds">;

export interface Preset extends Timing {
  id: string;
  title: string;
  desc: string;
}

/** The plans on the New session page (#113). */
export const PRESETS: Preset[] = [
  { id: "pomodoro", title: "Pomodoro", desc: "4 × 25, short breaks", focusMins: 25, breakMins: 5, longBreakMins: 15, rounds: 4 },
  { id: "deep", title: "Deep work", desc: "50 minutes", focusMins: 50, breakMins: 0, longBreakMins: 0, rounds: 1 },
  { id: "long", title: "Long session", desc: "90 minutes", focusMins: 90, breakMins: 0, longBreakMins: 0, rounds: 1 },
  { id: "custom", title: "Custom", desc: "Your length and breaks", focusMins: 30, breakMins: 5, longBreakMins: 0, rounds: 1 },
];

/** Focus blocks and breaks in order; the long break comes after every 4th round. */
export function planBlocks(t: Timing): { kind: "focus" | "break"; mins: number }[] {
  const out: { kind: "focus" | "break"; mins: number }[] = [];
  for (let round = 1; round <= t.rounds; round++) {
    out.push({ kind: "focus", mins: t.focusMins });
    if (round === t.rounds) break;
    const rest = round % 4 === 0 && t.longBreakMins > 0 ? t.longBreakMins : t.breakMins;
    if (rest > 0) out.push({ kind: "break", mins: rest });
  }
  return out;
}

/**
 * The running session's blocks, each with how much of it is done (0 to 1):
 * the current phase is `phaseDone` along, earlier blocks are full.
 */
export function roundStrip(t: Timing, phase: "focus" | "break", round: number, phaseDone: number) {
  let r = 0;
  let passed = false;
  return planBlocks(t).map((b) => {
    if (b.kind === "focus") r++;
    if (passed) return { ...b, done: 0 };
    if (b.kind === phase && r === round) {
      passed = true;
      return { ...b, done: Math.max(0, Math.min(1, phaseDone)) };
    }
    return { ...b, done: 1 };
  });
}

/** The whole session, breaks included. */
export function planMinutes(t: Timing): number {
  return planBlocks(t).reduce((n, b) => n + b.mins, 0);
}

/** One line on what a blocking profile holds back. */
export function profileSummary(p: Pick<Profile, "mode" | "categories" | "apps" | "sites">): string {
  if (p.mode === "allow_only") return "Allow-list only";
  const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
  const parts = [
    p.categories.length > 0 && count(p.categories.length, "category", "categories"),
    p.apps.length > 0 && count(p.apps.length, "app"),
    p.sites.length > 0 && count(p.sites.length, "site"),
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : "Nothing yet";
}

const MODE_KEY = "ft-quick-mode";

/** Focus or study: the last one picked, on Today or on New session. */
export function rememberedMode(): SessionMode {
  try {
    return localStorage.getItem(MODE_KEY) === "study" ? "study" : "focus";
  } catch {
    return "focus";
  }
}

export function rememberMode(mode: SessionMode) {
  try {
    localStorage.setItem(MODE_KEY, mode);
  } catch {
    // Private mode or storage full: the choice just isn't kept.
  }
}

/** A subject and task for the next New session page to start with. */
export type StudyPick = { subject: string; taskId: string };
let pick: StudyPick | null = null;

/** What `studyTask` left for New session; it stays until `clearStudyPick`. */
export function studyPick(): StudyPick | null {
  return pick;
}

export function clearStudyPick() {
  pick = null;
}

/** Opens the New session page set to this kind. */
export function newSession(mode: SessionMode) {
  rememberMode(mode);
  openPage("session");
}

/** Opens New session as a study session with this task (and its subject) picked. */
export function studyTask(subject: string, taskId: string) {
  pick = { subject, taskId };
  newSession("study");
}

/** Opens New session as a study session for this subject, with no task picked. */
export function studySubject(subject: string) {
  studyTask(subject, "");
}

/** The quick lengths: on Today and in the Ctrl K palette. */
export const LENGTHS = [
  { id: "25", label: "25 min", focusMins: 25, breakMins: 0, longBreakMins: 0, rounds: 1 },
  { id: "50", label: "50 min", focusMins: 50, breakMins: 0, longBreakMins: 0, rounds: 1 },
  { id: "90", label: "90 min", focusMins: 90, breakMins: 0, longBreakMins: 0, rounds: 1 },
  { id: "pomodoro", label: "Pomodoro 4 × 25", focusMins: 25, breakMins: 5, longBreakMins: 15, rounds: 4 },
];

/** Each mode's usual blocking profile. */
export function usualProfile(mode: SessionMode): string {
  return mode === "study" ? "Study Mode" : "Work Mode";
}

/** A quick session: one of LENGTHS, no goal or task. */
export function quickPlan(mode: SessionMode, length: (typeof LENGTHS)[number], profileId: number | null, subject = ""): FocusPlan {
  return {
    label: mode === "study" ? subject || "Study" : "Focus",
    focusMins: length.focusMins,
    breakMins: length.breakMins,
    longBreakMins: length.longBreakMins,
    rounds: length.rounds,
    profileId,
    mode,
    subject: mode === "study" ? subject || null : null,
    goalText: null,
    goalId: null,
    task: null,
    taskTitle: null,
  };
}

/** What the New session form sends: names fall back to the subject or plan, and a goal or task links up. */
export function formPlan(form: {
  mode: SessionMode;
  timing: Timing;
  preset: Preset;
  name: string;
  subject: string;
  goalText: string;
  profileId: number | null;
  openGoals: Pick<GoalStatus, "id" | "label">[];
  task: Pick<StudyTask, "id" | "title"> | null;
}): FocusPlan {
  const { mode, timing, preset, task } = form;
  const subject = form.subject.trim();
  const goalText = form.goalText.trim();
  return {
    focusMins: timing.focusMins,
    breakMins: timing.breakMins,
    longBreakMins: timing.longBreakMins,
    rounds: timing.rounds,
    label: form.name.trim() || fallbackName(mode, preset, subject),
    profileId: form.profileId,
    mode,
    subject: mode === "study" ? subject || null : null,
    goalText: goalText || null,
    goalId: form.openGoals.find((g) => g.label === goalText)?.id ?? null,
    task: task?.id ?? null,
    taskTitle: task?.title ?? null,
  };
}

/** A session's name when none is typed. */
export function fallbackName(mode: SessionMode, preset: Preset, subject: string): string {
  if (mode === "study") return subject.trim() || "Study";
  return preset.id === "custom" ? "Focus" : preset.title;
}

/** How much a session holds back, or lets through, in a few words. */
export function heldBackLabel(p: BlockPreview): string {
  const allow = p.mode === "allow_only";
  const count = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;
  const what = `${count((allow ? p.allowedApps : p.blockedApps).length, "app")} and ${count((allow ? p.allowedSites : p.blockedSites).length, "site")}`;
  return allow ? `Only ${what} allowed` : `${what} held back`;
}
