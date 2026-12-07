import type { SessionRow } from "./types";

/** The hours a set of day lanes spans: whole hours from `start` to `end`, within 0–24. */
export interface HourBounds {
  start: number;
  end: number;
}

const DEFAULT_BOUNDS: HourBounds = { start: 8, end: 24 };
/** The narrowest a block may get, in percent of the track, so a short session stays visible. */
const MIN_WIDTH = 0.6;

/** Sessions grouped by day: newest day first, and each day's sessions newest start first. */
export function groupByDay(rows: SessionRow[]): [string, SessionRow[]][] {
  const map = new Map<string, SessionRow[]>();
  for (const r of rows) map.set(r.day, [...(map.get(r.day) ?? []), r]);
  return [...map.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([day, list]) => [day, [...list].sort((a, b) => b.start.localeCompare(a.start))]);
}

/** "YYYY-MM-DD HH:MM:SS" as an hour of `day`; a time on a later date counts as 24 (clipped at midnight). */
function hourOf(ts: string, day: string): number {
  if (ts.slice(0, 10) > day) return 24;
  return Number(ts.slice(11, 13)) + Number(ts.slice(14, 16)) / 60;
}

const clampHour = (h: number) => Math.min(24, Math.max(0, h));

/** The shared hour axis: earliest start hour (floored) to latest end hour (ceiled); 8–24 when empty. */
export function hourBounds(rows: SessionRow[]): HourBounds {
  if (!rows.length) return { ...DEFAULT_BOUNDS };
  let lo = 24;
  let hi = 0;
  for (const r of rows) {
    lo = Math.min(lo, hourOf(r.start, r.day));
    hi = Math.max(hi, hourOf(r.end, r.day));
  }
  const start = clampHour(Math.floor(lo));
  const end = clampHour(Math.ceil(hi));
  if (end > start) return { start, end };
  // A zero-length span (one instant on the hour): widen it to one hour.
  return start < 24 ? { start, end: start + 1 } : { start: 23, end: 24 };
}

/** Where a session's block sits on the track, in percent: `left` from the axis start, `width` at least 0.6. */
export function blockPos(row: SessionRow, bounds: HourBounds): { left: number; width: number } {
  const span = bounds.end - bounds.start;
  const fit = (h: number) => Math.min(bounds.end, Math.max(bounds.start, h));
  const s = fit(hourOf(row.start, row.day));
  const e = fit(hourOf(row.end, row.day));
  const left = ((s - bounds.start) / span) * 100;
  const width = Math.max(MIN_WIDTH, ((e - s) / span) * 100);
  return { left: Math.min(left, 100 - width), width };
}

/** The categories present in `rows`, unique and sorted. */
export function categoriesOf(rows: SessionRow[]): string[] {
  return [...new Set(rows.map((r) => r.category))].sort((a, b) => a.localeCompare(b));
}

/** Five evenly spaced axis labels from `start` to `end`, rounded to whole hours. */
export function axisHours(bounds: HourBounds): number[] {
  const step = (bounds.end - bounds.start) / 4;
  return Array.from({ length: 5 }, (_, i) => Math.round(bounds.start + i * step));
}
