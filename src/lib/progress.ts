/** Pure helpers for the Progress page (#123): wording and tones, no React. */
import { dayLabel, fmtDuration, pctChange } from "./format";
import type { Streak, WeekReview } from "./types";

export type DeltaTone = "ok" | "distraction" | "muted";

/** The aria-label of a streak's history dots: how many of the last days qualified. */
export function dotLabel(recent: boolean[], kind: Streak["kind"]): string {
  const n = recent.filter(Boolean).length;
  const what = kind === "focus" ? "with a finished focus session" : "within your limits";
  return `Last ${recent.length} days: ${n} ${what}`;
}

/**
 * This week against the week before: "12% less" in the ok colour when it moved
 * the right way, in the distraction colour when not; "—" without earlier data.
 */
export function delta(cur: number, prev: number, betterWhen: "less" | "more"): { text: string; tone: DeltaTone } {
  const c = pctChange(cur, prev);
  if (c === null) return { text: "—", tone: "muted" };
  if (c === 0) return { text: "no change", tone: "muted" };
  const less = c < 0;
  const good = betterWhen === "less" ? less : !less;
  return { text: `${Math.abs(c)}% ${less ? "less" : "more"}`, tone: good ? "ok" : "distraction" };
}

/** The week goal's bar and caption, or null with no goal set. */
export function goalText(goalMins: number | null, distractingSecs: number): { usedPct: number; text: string; over: boolean } | null {
  if (goalMins === null) return null;
  const goal = goalMins * 60;
  const used = Math.max(0, distractingSecs);
  const over = used > goal;
  const usedPct = goal > 0 ? Math.min(100, (used / goal) * 100) : 100;
  const rest = over ? `${fmtDuration(used - goal)} over` : `${fmtDuration(goal - used)} left`;
  return { usedPct, text: `${fmtDuration(used)} used · ${rest}`, over };
}

export interface Highlight {
  text: string;
  tone: "ok" | "distraction";
}

/** Best day, biggest cut and what went up; a line without data is left out. */
export function highlights(r: WeekReview): Highlight[] {
  const out: Highlight[] = [];
  if (r.bestDay && r.bestDay[1] > 0) {
    out.push({ text: `Best day: ${dayLabel(r.bestDay[0])}, ${fmtDuration(r.bestDay[1])} productive`, tone: "ok" });
  }
  const cut = r.changes[0];
  if (cut && cut.pct < 0) {
    out.push({ text: `Biggest cut: ${cut.name}, down ${Math.abs(cut.pct)}% (${fmtDuration(cut.secs)})`, tone: "ok" });
  }
  const up = r.changes[r.changes.length - 1];
  if (up && up.pct > 0) {
    out.push({ text: `Went up: ${up.name}, up ${up.pct}%`, tone: "distraction" });
  }
  return out;
}
