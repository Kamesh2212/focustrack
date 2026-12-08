import { fmtDuration } from "./format";

/**
 * Today's heading (#112): the time of day, then what's left of Focus first
 * while it blocks, else how much focus there has been so far.
 */
export function greeting(hour: number, focusFirstLeftSecs: number | null, focusedSecs: number): string {
  const part = hour < 5 ? "Good night" : hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  if (focusFirstLeftSecs !== null && focusFirstLeftSecs > 0) return `${part}. ${fmtDuration(focusFirstLeftSecs)} of focus to go.`;
  if (focusedSecs >= 60) return `${part}. ${fmtDuration(focusedSecs)} of focus so far.`;
  return `${part}. Ready when you are.`;
}

/**
 * The hours the day ribbon shows: from 06:00 (or the first hour used, if
 * earlier) up to and including the current hour.
 */
export function ribbonHours(hourly: number[], nowHour: number): { hour: number; secs: number }[] {
  const first = hourly.findIndex((s) => s > 0);
  const start = nowHour < 6 ? 0 : Math.min(6, first === -1 ? 6 : first);
  return hourly.slice(start, nowHour + 1).map((secs, i) => ({ hour: start + i, secs }));
}
