import type { DayKinds, DayTotal, DeviceTotal } from "./types";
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

/** Productive, neutral and distracting time over all the days. */
export function kindTotals(days: DayKinds[]): { productive: number; neutral: number; distracting: number } {
  return days.reduce(
    (t, d) => ({
      productive: t.productive + d.productiveSecs,
      neutral: t.neutral + d.neutralSecs,
      distracting: t.distracting + d.distractingSecs,
    }),
    { productive: 0, neutral: 0, distracting: 0 },
  );
}

/** A day's 24 hours as 12 two-hour cells, for narrow heatmaps. */
export function twoHourly(hours: number[]): number[] {
  return Array.from({ length: 12 }, (_, i) => (hours[2 * i] ?? 0) + (hours[2 * i + 1] ?? 0));
}

/** Whether bar `i` of `count` gets an axis label when only about `max` fit. */
export function labelled(i: number, count: number, max: number): boolean {
  return count <= max || i % Math.ceil(count / max) === 0;
}

/** The device filter as chips: the groups, then each device; the one in your hand is "This phone". */
export function deviceChips(devices: DeviceTotal[]): { value: string; label: string }[] {
  const mobile = (d: DeviceTotal) => d.platform === "android" || d.platform === "ios";
  return [
    { value: "all", label: "All devices" },
    { value: "desktop", label: "Computers" },
    ...(devices.some(mobile) ? [{ value: "mobile", label: "Phones" }] : []),
    ...devices.map((d) => ({ value: d.id, label: d.current && mobile(d) ? "This phone" : d.name })),
  ];
}

/** "weekends 45% lower", or null when there is nothing to say. */
export function weekendDiff(weekdayAvg: number, weekendAvg: number): string | null {
  const pct = pctChange(weekendAvg, weekdayAvg);
  if (pct === null || pct === 0) return null;
  return `weekends ${Math.abs(pct)}% ${pct < 0 ? "lower" : "higher"}`;
}
