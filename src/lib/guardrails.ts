import { fmtDuration } from "./format";
import type { FocusFirstStatus, PauseConfig, Schedule, ScheduleStatus } from "./types";

/** One stretch of blocking on the week strip, in hours of the day (0–24). */
export interface Band {
  start: number;
  end: number;
  kind: "schedule" | "focusFirst";
  name: string;
}

export interface WeekRow {
  label: string;
  bands: Band[];
}

export const WEEKDAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** "22:30" as 22.5. */
function hours(hm: string): number {
  const [h, m] = hm.split(":").map(Number);
  return (h || 0) + (m || 0) / 60;
}

/** 22.5 as "22:30"; 24 stays "24:00". */
export function hhmm(h: number): string {
  const mins = Math.round(h * 60);
  return `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;
}

/** Monday first: 0 is Monday, 6 is Sunday. */
function weekday(d: Date): number {
  return (d.getDay() + 6) % 7;
}

/**
 * This week's blocking, Monday to Sunday: enabled schedules on their days (an overnight one runs on into the
 * next morning, Sunday's into Monday's), and Focus first from the end of the morning's schedule until the goal
 * is met. Today, Focus first shows only while it still applies, and runs to now plus the time left.
 */
export function weekBands(schedules: Schedule[], focusFirst: FocusFirstStatus | null, now: Date): WeekRow[] {
  const days: Band[][] = WEEKDAY_LABELS.map(() => []);
  const add = (day: number, start: number, end: number, kind: Band["kind"], name: string) => {
    const s = Math.max(0, start);
    const e = Math.min(24, end);
    if (e > s) days[day].push({ start: s, end: e, kind, name });
  };

  for (const x of schedules) {
    if (!x.enabled) continue;
    const start = hours(x.start);
    const end = hours(x.end);
    x.days.forEach((on, i) => {
      if (!on) return;
      if (end > start) {
        add(i, start, end, "schedule", x.name);
      } else {
        add(i, start, 24, "schedule", x.name);
        add((i + 1) % 7, 0, end, "schedule", x.name);
      }
    });
  }
  for (const d of days) d.sort((a, b) => a.start - b.start);

  const ff = focusFirst;
  if (ff?.config.enabled) {
    const today = weekday(now);
    const nowH = now.getHours() + now.getMinutes() / 60;
    const goal = ff.targetSecs / 3600;
    for (let i = today; i < 7; i++) {
      if (ff.config.weekdaysOnly && i >= 5) continue;
      // It starts once the morning's schedule ends, if one runs from midnight.
      const start = Math.max(0, ...days[i].filter((b) => b.start === 0).map((b) => b.end));
      if (i === today) {
        if (!ff.appliesToday || ff.skippedToday || ff.productiveSecs >= ff.targetSecs) continue;
        const left = (ff.targetSecs - ff.productiveSecs) / 3600;
        if (ff.blocking) {
          add(i, start, Math.max(nowH, start) + left, "focusFirst", "Focus first");
          continue;
        }
      }
      add(i, start, start + goal, "focusFirst", "Focus first");
    }
  }

  return WEEKDAY_LABELS.map((label, i) => ({ label, bands: days[i] }));
}

/** What a row of the strip says to a screen reader, such as "Mon: Bedtime 22:30–24:00, Focus first until goal met". */
export function bandText(row: WeekRow): string {
  if (row.bands.length === 0) return `${row.label}: nothing blocked`;
  const parts = [
    ...row.bands.filter((b) => b.kind === "schedule").map((b) => `${b.name} ${hhmm(b.start)}–${hhmm(b.end)}`),
    ...row.bands.filter((b) => b.kind === "focusFirst").map(() => "Focus first until goal met"),
  ];
  return `${row.label}: ${parts.join(", ")}`;
}

/** The header's "Right now" line: Focus first first, then a schedule, else nothing. */
export function rightNowText(focusFirst: FocusFirstStatus | null, schedules: ScheduleStatus | null): string {
  if (focusFirst?.blocking) return `Right now: Focus first is blocking ${focusFirst.profileName ?? "distractions"}`;
  if (schedules?.active) return `Right now: ${schedules.active.name} until ${schedules.active.until.slice(11, 16)}`;
  return "Right now: nothing is blocked";
}

/** The Rules rows on phones: each rule in a few words, empty while it loads. */
export function focusFirstSummary(s: FocusFirstStatus | null): string {
  if (!s) return "";
  if (!s.config.enabled) return "Off";
  return `${fmtDuration(s.targetSecs)} productive first · ${s.config.weekdaysOnly ? "weekdays" : "every day"}`;
}

export function schedulesSummary(s: ScheduleStatus | null): string {
  if (!s) return "";
  if (s.schedules.length === 0) return "None yet";
  const on = s.schedules.filter((x) => x.enabled);
  return on.length ? on.map((x) => `${x.name} ${x.start}–${x.end}`).join(", ") : "All off";
}

export function pauseSummary(c: PauseConfig | null): string {
  if (!c) return "";
  return c.enabled ? `${c.secs} s pause, then ${c.allowMins} min without` : "Off";
}
