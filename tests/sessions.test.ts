import { describe, expect, it } from "vitest";
import { filterSessions, latestUnseen, rangeStart, resultOf, sessionStats } from "../src/lib/sessions";
import { roundStrip } from "../src/lib/session";
import type { FocusEvent, FocusRecord } from "../src/lib/types";

const rec = (over: Partial<FocusRecord>): FocusRecord => ({
  id: 1,
  label: "Deep work",
  mode: "focus",
  subject: null,
  goalText: null,
  goalId: null,
  day: "2026-12-04",
  start: "2026-12-04 20:30:00",
  end: "2026-12-04 20:49:00",
  plannedSecs: 3000,
  actualSecs: 1140,
  completed: false,
  paused: false,
  ...over,
});

const quit: FocusEvent = { at: "2026-12-04 20:49:30", kind: "quit", label: "Deep work" };

describe("Sessions filters", () => {
  it("counts this week and 30 days back from today, today included", () => {
    expect(rangeStart("week", "2026-12-05")).toBe("2026-11-29");
    expect(rangeStart("month", "2026-12-05")).toBe("2026-11-06");
  });

  it("filters by kind and range", () => {
    const list = [rec({ id: 1 }), rec({ id: 2, mode: "study" }), rec({ id: 3, day: "2026-11-20" })];
    expect(filterSessions(list, "all", "week", "2026-12-05").map((r) => r.id)).toEqual([1, 2]);
    expect(filterSessions(list, "study", "month", "2026-12-05").map((r) => r.id)).toEqual([2]);
  });
});

describe("session result", () => {
  it("is interrupted when FocusTrack quit while it ran", () => {
    expect(resultOf(rec({}), [quit])).toBe("interrupted");
  });

  it("is ended early otherwise, and the flags win", () => {
    expect(resultOf(rec({}), [{ ...quit, label: "Other" }])).toBe("ended early");
    expect(resultOf(rec({}), [{ ...quit, at: "2026-12-04 21:30:00" }])).toBe("ended early");
    expect(resultOf(rec({ completed: true }), [quit])).toBe("completed");
    expect(resultOf(rec({ paused: true }), [])).toBe("paused");
  });

  it("adds up the totals", () => {
    const s = sessionStats([rec({ id: 1 }), rec({ id: 2, mode: "study", completed: true, actualSecs: 3000 }), rec({ id: 3, paused: true })], [quit]);
    expect(s).toMatchObject({ count: 3, study: 1, completed: 1, endedEarly: 1, paused: 1, focusedSecs: 1140 + 3000 + 1140 });
    expect(s.longest?.id).toBe(2);
  });
});

describe("round strip", () => {
  const plan = { focusMins: 25, breakMins: 5, longBreakMins: 15, rounds: 4 };

  it("fills the rounds before, part of this one, none after", () => {
    expect(roundStrip(plan, "focus", 2, 0.43).map((b) => b.done)).toEqual([1, 1, 0.43, 0, 0, 0, 0]);
  });

  it("marks a break as the current block", () => {
    expect(roundStrip(plan, "break", 1, 0.5).map((b) => b.done)).toEqual([1, 0.5, 0, 0, 0, 0, 0]);
  });
});

describe("latestUnseen", () => {
  const now = new Date("2026-12-08T12:00:00").getTime();
  const quit: FocusEvent = { at: "2026-12-08 11:50:00", kind: "quit", label: "Deep work" };
  const older: FocusEvent = { at: "2026-12-08 09:00:00", kind: "closed", label: "Pomodoro" };

  it("is null with no events", () => expect(latestUnseen([], null, now)).toBeNull());
  it("is null when the newest is older than a day", () =>
    expect(latestUnseen([{ ...quit, at: "2026-12-07 11:59:00" }], null, now)).toBeNull());
  it("is null once the newest was seen", () => {
    expect(latestUnseen([older, quit], quit.at, now)).toBeNull();
    expect(latestUnseen([older, quit], "2026-12-08 11:55:00", now)).toBeNull();
  });
  it("returns the newest unseen event, whatever the order", () => {
    expect(latestUnseen([older, quit], null, now)).toBe(quit);
    expect(latestUnseen([quit, older], older.at, now)).toBe(quit);
  });
});
