import type { DayTotal } from "./types";
import { RANGE_LABELS, dayLabel, pctChange, type RangeKey } from "./format";

/** The page heading for a range: "Last 7 days", or "29 Nov – 5 Dec" for a custom one. */
export function rangeTitle(key: RangeKey, from: string, to: string): string {
  if (key !== "custom") return RANGE_LABELS[key];
  return from === to ? dayLabel(from) : `${dayLabel(from)} – ${dayLabel(to)}`;
}

/** "29 Nov – 5 Dec · all devices", or just the date for one day. */
export function rangeSubtitle(from: string, to: string, deviceLabel: string): string {
  const dates = from === to ? dayLabel(from) : `${dayLabel(from)} – ${dayLabel(to)}`;
  return `${dates} · ${deviceLabel}`;
}

/** The change against the period before, or null when there is nothing to compare. */
export function changeText(cur: number, prev: number): { text: string; tone: "ok" | "muted" } | null {
  const pct = pctChange(cur, prev);
  if (pct === null) return null;
  if (pct < 0) return { text: `${-pct}% less than the period before`, tone: "ok" };
  if (pct > 0) return { text: `${pct}% more than the period before`, tone: "muted" };
  return { text: "same as the period before", tone: "muted" };
}

/** `part` as a whole percentage of `whole`; 0 when there is no whole. */
export function share(part: number, whole: number): number {
  return whole > 0 ? Math.round((part / whole) * 100) : 0;
}

/** Average active seconds for Mon..Sun, over the days of that weekday present in `days`. */
export function weekdayAverages(days: DayTotal[]): number[] {
  const sums = Array.from({ length: 7 }, () => 0);
  const counts = Array.from({ length: 7 }, () => 0);
  for (const d of days) {
    // Parsed as local parts, so a date never shifts a day.
    const [y, m, day] = d.day.split("-").map(Number);
    const i = (new Date(y, m - 1, day).getDay() + 6) % 7;
    sums[i] += d.activeSecs;
    counts[i] += 1;
  }
  return sums.map((s, i) => (counts[i] ? s / counts[i] : 0));
}

/** "weekends 45% lower", or null when there is nothing to say. */
export function weekendDiff(weekdayAvg: number, weekendAvg: number): string | null {
  const pct = pctChange(weekendAvg, weekdayAvg);
  if (pct === null || pct === 0) return null;
  return `weekends ${Math.abs(pct)}% ${pct < 0 ? "lower" : "higher"}`;
}
