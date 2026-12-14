/** Pure rules of the Study page. */
import type { FocusRecord, StudyTask } from "./types";

/** Unfinished tasks, soonest due first; then finished ones, latest first. */
export function splitTasks(tasks: StudyTask[]) {
  return {
    open: tasks.filter((t) => !t.doneAt).sort((a, b) => (a.due ?? "9").localeCompare(b.due ?? "9") || a.title.localeCompare(b.title)),
    done: tasks.filter((t) => t.doneAt).sort((a, b) => b.doneAt!.localeCompare(a.doneAt!)),
  };
}

/** Start and end of time added by hand. An end before the start means it went past midnight. */
export function entrySpan(day: string, from: string, to: string) {
  const [y, m, d] = day.split("-").map(Number);
  const n = new Date(y, m - 1, d + (to < from ? 1 : 0));
  const endDay = `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}-${String(n.getDate()).padStart(2, "0")}`;
  return { start: `${day} ${from}:00`, end: `${endDay} ${to}:00` };
}

/** The latest study sessions. */
export function recentStudy(history: FocusRecord[]): FocusRecord[] {
  return history
    .filter((r) => r.mode === "study")
    .sort((a, b) => b.start.localeCompare(a.start))
    .slice(0, 4);
}

export const sessionTag = (r: FocusRecord) => (r.completed ? "completed" : r.paused ? "paused" : "ended early");

export const streakText = (days: number, best: number) => `Streak ${days} ${days === 1 ? "day" : "days"} · best ${best}`;
