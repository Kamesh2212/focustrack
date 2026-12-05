import { describe, expect, it } from "vitest";
import { addDays, clock, countdown, fmtDuration, hourLabel, pctChange, toHours } from "../src/lib/format";

describe("time formatting", () => {
  it("shows durations the short way", () => {
    expect(fmtDuration(8100)).toBe("2h 15m");
    expect(fmtDuration(7200)).toBe("2h");
    expect(fmtDuration(2400)).toBe("40m");
    expect(fmtDuration(42)).toBe("42s");
    expect(fmtDuration(-5)).toBe("0s");
  });

  it("counts down with hours only when needed", () => {
    expect(countdown(1109)).toBe("18:29");
    expect(countdown(3909)).toBe("1:05:09");
    expect(countdown(0)).toBe("0:00");
    expect(countdown(-30)).toBe("0:00");
  });

  it("moves across month and year ends", () => {
    expect(addDays("2026-11-30", 1)).toBe("2026-12-01");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("reads the backend's times and numbers", () => {
    expect(clock("2026-11-18 09:05:00")).toBe("09:05");
    expect(toHours(5400)).toBe(1.5);
    expect(pctChange(150, 100)).toBe(50);
    expect(pctChange(10, 0)).toBeNull();
    expect([0, 9, 12, 15].map(hourLabel)).toEqual(["12a", "9a", "12p", "3p"]);
  });
});
