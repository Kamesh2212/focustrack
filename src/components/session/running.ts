import { useNow } from "../../lib/hooks";
import { tsMs } from "../../lib/format";
import type { FocusStatus } from "../../lib/types";

/** Seconds left in the current phase. */
export function useLeft(f: FocusStatus): number {
  const now = useNow(1000);
  return f.paused ? f.remainingSecs : Math.max(0, (tsMs(f.endsAt) - now) / 1000);
}

export const notebookOf = (f: FocusStatus) => f.subject || "Quick notes";

export function phaseName(f: FocusStatus): string {
  if (f.paused) return "Paused";
  if (f.phase === "break") return "Break";
  return f.mode === "study" ? "Studying" : "Focusing";
}
