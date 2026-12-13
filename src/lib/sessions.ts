import { addDays, dayLabel, tsMs, weekdayShort } from "./format";
import type { FocusEvent, FocusRecord, GoalStatus } from "./types";

/** The Sessions page's filters (#114). */
export type KindFilter = "all" | "focus" | "study";
export type Range = "week" | "month";
export type Result = "completed" | "ended early" | "paused" | "interrupted";

const pad = (n: number) => String(n).padStart(2, "0");

/** The range's first day (YYYY-MM-DD): the last 7 or 30 days, today included. */
export function rangeStart(range: Range, today: string): string {
  const [y, m, d] = today.split("-").map(Number);
  const t = new Date(y, m - 1, d - (range === "week" ? 6 : 29));
  return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`;
}

export function filterSessions(list: FocusRecord[], kind: KindFilter, range: Range, today: string): FocusRecord[] {
  const from = rangeStart(range, today);
  return list.filter((r) => r.day >= from && (kind === "all" || r.mode === kind));
}

/** Leeway after a session's end for the quit or close that ended it. */
const QUIT_SLACK_MS = 2 * 60_000;

/** The interruption that ended a session, if FocusTrack quit or closed while it ran. */
export function interruptionOf(r: FocusRecord, events: FocusEvent[]): FocusEvent | null {
  const start = tsMs(r.start);
  const end = tsMs(r.end ?? r.start) + QUIT_SLACK_MS;
  return events.find((e) => e.label === r.label && tsMs(e.at) >= start && tsMs(e.at) <= end) ?? null;
}


const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The newest interruption to tell the user about: from the last 24 hours and
 * newer than the one they last saw (`seen`, its `at`), else null.
 */
export function latestUnseen(events: FocusEvent[], seen: string | null, now: number): FocusEvent | null {
  const newest = events.reduce<FocusEvent | null>((best, e) => (!best || e.at > best.at ? e : best), null);
  if (!newest || now - tsMs(newest.at) > DAY_MS) return null;
  return seen !== null && newest.at <= seen ? null : newest;
}

/** "Today", "Yesterday", a weekday within the past week, else "18 Nov". */
export function whenLabel(day: string, today: string): string {
  if (day === today) return "Today";
  if (day === addDays(today, -1)) return "Yesterday";
  return day >= rangeStart("week", today) ? weekdayShort(day) : dayLabel(day);
}

/** The daily "Focus sessions" goal: the one that's on, else one that's switched off. */
export function sessionGoal(goals: GoalStatus[]): GoalStatus | undefined {
  const all = goals.filter((g) => g.kind === "min_focus_sessions");
  return all.find((g) => g.enabled) ?? all[0];
}

export function resultOf(r: FocusRecord, events: FocusEvent[]): Result {
  if (r.completed) return "completed";
  if (r.paused) return "paused";
  return interruptionOf(r, events) ? "interrupted" : "ended early";
}

export interface SessionStats {
  count: number;
  study: number;
  focusedSecs: number;
  plannedSecs: number;
  completed: number;
  endedEarly: number;
  paused: number;
  longest: FocusRecord | null;
}

export function sessionStats(list: FocusRecord[], events: FocusEvent[]): SessionStats {
  const results = list.map((r) => resultOf(r, events));
  const longest = list.reduce<FocusRecord | null>((best, r) => (!best || r.actualSecs > best.actualSecs ? r : best), null);
  return {
    count: list.length,
    study: list.filter((r) => r.mode === "study").length,
    focusedSecs: list.reduce((n, r) => n + r.actualSecs, 0),
    plannedSecs: list.reduce((n, r) => n + r.plannedSecs, 0),
    completed: results.filter((x) => x === "completed").length,
    endedEarly: results.filter((x) => x === "ended early" || x === "interrupted").length,
    paused: results.filter((x) => x === "paused").length,
    longest,
  };
}
