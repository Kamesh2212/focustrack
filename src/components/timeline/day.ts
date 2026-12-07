import type { SessionRow } from "../../lib/types";

/** The pieces of a day's name: "Saturday", "Sat", "5", "December". */
export function dayParts(day: string): { weekday: string; short: string; date: string; month: string } {
  const [y, m, d] = day.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  return {
    weekday: dt.toLocaleDateString(undefined, { weekday: "long" }),
    short: dt.toLocaleDateString(undefined, { weekday: "short" }),
    date: String(d),
    month: dt.toLocaleDateString(undefined, { month: "long" }),
  };
}

export function dayTotal(rows: SessionRow[]): number {
  return rows.reduce((s, r) => s + r.secs, 0);
}
