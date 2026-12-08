import { describe, expect, it } from "vitest";
import { bandText, rightNowText, weekBands } from "../src/lib/guardrails";
import type { FocusFirstStatus, Schedule, ScheduleStatus } from "../src/lib/types";

const ALL = [true, true, true, true, true, true, true];
const only = (i: number) => ALL.map((_, j) => j === i);
const sched = (x: Partial<Schedule>): Schedule => ({ id: "s", name: "Bedtime", start: "22:30", end: "07:00", days: ALL, profile: null, enabled: true, ...x });
const ff = (x: Partial<FocusFirstStatus> = {}, weekdaysOnly = false): FocusFirstStatus => ({
  config: { enabled: true, mins: 180, profile: null, weekdaysOnly, skippedDay: null, devices: [] },
  profileId: 1,
  profileName: "Study Mode",
  productiveSecs: 3600,
  targetSecs: 3 * 3600,
  appliesToday: true,
  skippedToday: false,
  blocking: true,
  ...x,
});
// Monday 7 December 2026, 10:00.
const MON = new Date(2026, 11, 7, 10, 0);
// Wednesday 9 December 2026, 10:00.
const WED = new Date(2026, 11, 9, 10, 0);
const span = (b: { start: number; end: number }) => [b.start, b.end];

describe("weekBands", () => {
  it("draws an overnight schedule on its day and into the next morning", () => {
    const w = weekBands([sched({ days: only(0) })], null, MON);
    expect(w.map((d) => d.label)).toEqual(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]);
    expect(w[0].bands.map(span)).toEqual([[22.5, 24]]);
    expect(w[1].bands.map(span)).toEqual([[0, 7]]);
    expect(w.slice(2).every((d) => d.bands.length === 0)).toBe(true);
  });

  it("wraps Sunday's overnight schedule to Monday", () => {
    const w = weekBands([sched({ days: only(6) })], null, MON);
    expect(w[6].bands.map(span)).toEqual([[22.5, 24]]);
    expect(w[0].bands.map(span)).toEqual([[0, 7]]);
  });

  it("draws nothing for a disabled schedule", () => {
    expect(weekBands([sched({ enabled: false })], null, MON).every((d) => d.bands.length === 0)).toBe(true);
  });

  it("leaves Saturday and Sunday out for Focus first on weekdays only", () => {
    const w = weekBands([], ff({ blocking: false, productiveSecs: 0 }, true), WED);
    const has = w.map((d) => d.bands.some((b) => b.kind === "focusFirst"));
    expect(has).toEqual([false, false, true, true, true, false, false]);
  });

  it("shows no band today once the goal is met or the day is skipped", () => {
    const met = weekBands([], ff({ productiveSecs: 3 * 3600, blocking: false }), WED);
    expect(met[2].bands).toEqual([]);
    expect(met[3].bands.length).toBe(1);
    const skipped = weekBands([], ff({ skippedToday: true, blocking: false }), WED);
    expect(skipped[2].bands).toEqual([]);
  });

  it("runs today's band to now plus the time left while it blocks", () => {
    const w = weekBands([sched({})], ff({ productiveSecs: 3600 }), WED);
    const today = w[2].bands.find((b) => b.kind === "focusFirst")!;
    expect(span(today)).toEqual([7, 12]);
  });

  it("starts Focus first when the morning's schedule ends and lasts the goal", () => {
    const w = weekBands([sched({})], ff(), WED);
    const thu = w[3].bands.find((b) => b.kind === "focusFirst")!;
    expect(span(thu)).toEqual([7, 10]);
    // Days before today get none.
    expect(w[0].bands.some((b) => b.kind === "focusFirst")).toBe(false);
  });

  it("clips bands to the day", () => {
    const w = weekBands([sched({ start: "22:00", end: "06:00" })], ff({ targetSecs: 30 * 3600, blocking: false, productiveSecs: 0 }), MON);
    expect(w[1].bands.find((b) => b.kind === "focusFirst")!.end).toBe(24);
  });
});

describe("bandText", () => {
  it("names each schedule with its hours, then Focus first", () => {
    expect(
      bandText({
        label: "Mon",
        bands: [
          { start: 10, end: 13, kind: "focusFirst", name: "Focus first" },
          { start: 22.5, end: 24, kind: "schedule", name: "Bedtime" },
        ],
      }),
    ).toBe("Mon: Bedtime 22:30–24:00, Focus first until goal met");
  });
  it("says when nothing is blocked", () => {
    expect(bandText({ label: "Sat", bands: [] })).toBe("Sat: nothing blocked");
  });
});

describe("rightNowText", () => {
  const status = (active: ScheduleStatus["active"]): ScheduleStatus => ({ schedules: [], active, profiles: [] });
  const bedtime = { id: "s1", name: "Bedtime", until: "2026-12-08 07:00:00", profileId: 1, profileName: "Study Mode" };

  it("puts Focus first first", () => {
    expect(rightNowText(ff(), status(bedtime))).toBe("Right now: Focus first is blocking Study Mode");
  });
  it("names an active schedule and when it ends", () => {
    expect(rightNowText(ff({ blocking: false }), status(bedtime))).toBe("Right now: Bedtime until 07:00");
  });
  it("says when nothing is blocked", () => {
    expect(rightNowText(null, status(null))).toBe("Right now: nothing is blocked");
  });
});
