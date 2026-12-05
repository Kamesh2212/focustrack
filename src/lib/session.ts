import type { FocusPlan } from "./types";

export type SessionMode = "focus" | "study";

/** The quick lengths: on Today and in the Ctrl K palette. */
export const LENGTHS = [
  { id: "25", label: "25 min", focusMins: 25, breakMins: 0, longBreakMins: 0, rounds: 1 },
  { id: "50", label: "50 min", focusMins: 50, breakMins: 0, longBreakMins: 0, rounds: 1 },
  { id: "90", label: "90 min", focusMins: 90, breakMins: 0, longBreakMins: 0, rounds: 1 },
  { id: "pomodoro", label: "Pomodoro 4 × 25", focusMins: 25, breakMins: 5, longBreakMins: 15, rounds: 4 },
];

/** Each mode's usual blocking profile. */
export function usualProfile(mode: SessionMode): string {
  return mode === "study" ? "Study Mode" : "Work Mode";
}

/** A quick session: one of LENGTHS, no goal or task. */
export function quickPlan(mode: SessionMode, length: (typeof LENGTHS)[number], profileId: number | null, subject = ""): FocusPlan {
  return {
    label: mode === "study" ? subject || "Study" : "Focus",
    focusMins: length.focusMins,
    breakMins: length.breakMins,
    longBreakMins: length.longBreakMins,
    rounds: length.rounds,
    profileId,
    mode,
    subject: mode === "study" ? subject || null : null,
    goalText: null,
    goalId: null,
    task: null,
    taskTitle: null,
  };
}
