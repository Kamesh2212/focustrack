import { describe, expect, it } from "vitest";
import { changeText, rangeSubtitle, rangeTitle, share, weekdayAverages, weekendDiff } from "../src/lib/insights";

const day = (d: string, activeSecs: number) => ({ day: d, activeSecs, idleSecs: 0 });

describe("range heading", () => {
  it("names the fixed ranges", () => {
    expect(rangeTitle("today", "2026-12-05", "2026-12-05")).toBe("Today");
    expect(rangeTitle("yesterday", "2026-12-04", "2026-12-04")).toBe("Yesterday");
    expect(rangeTitle("7d", "2026-11-29", "2026-12-05")).toBe("Last 7 days");
    expect(rangeTitle("30d", "2026-11-06", "2026-12-05")).toBe("Last 30 days");
  });

  it("gives a custom range as two dates", () => {
    const t = rangeTitle("custom", "2026-11-29", "2026-12-05");
    expect(t).toContain("–");
    expect(t).toContain("29");
    expect(t).toContain("5");
    expect(rangeTitle("custom", "2026-11-29", "2026-11-29")).not.toContain("–");
  });

  it("puts the device after the dates", () => {
    expect(rangeSubtitle("2026-12-05", "2026-12-05", "all devices")).toMatch(/ · all devices$/);
    expect(rangeSubtitle("2026-11-29", "2026-12-05", "Home PC")).toContain("–");
  });
});

describe("change against the period before", () => {
  it("is good news when it is less", () => {
    expect(changeText(92, 100)).toEqual({ text: "8% less than the period before", tone: "ok" });
  });
  it("is muted when it is more", () => {
    expect(changeText(150, 100)).toEqual({ text: "50% more than the period before", tone: "muted" });
  });
  it("says so when it is equal", () => {
    expect(changeText(100, 100)).toEqual({ text: "same as the period before", tone: "muted" });
  });
  it("is hidden without earlier data", () => {
    expect(changeText(100, 0)).toBeNull();
  });
});

describe("share", () => {
  it("rounds to a percentage", () => {
    expect(share(1, 3)).toBe(33);
    expect(share(2, 3)).toBe(67);
  });
  it("is 0 with nothing to divide by", () => {
    expect(share(5, 0)).toBe(0);
  });
});

describe("weekday averages", () => {
  it("averages each weekday over the days present", () => {
    // 2026-11-23 is a Monday. Ten days: Mon 23rd .. Wed 2nd, with the 26th and 27th missing.
    const days = [
      day("2026-11-23", 100), // Mon
      day("2026-11-24", 200), // Tue
      day("2026-11-25", 300), // Wed
      day("2026-11-28", 400), // Sat
      day("2026-11-29", 500), // Sun
      day("2026-11-30", 300), // Mon
      day("2026-12-01", 400), // Tue
      day("2026-12-02", 100), // Wed
    ];
    expect(weekdayAverages(days)).toEqual([200, 300, 200, 0, 0, 400, 500]);
  });
  it("is all zeros without days", () => {
    expect(weekdayAverages([])).toEqual([0, 0, 0, 0, 0, 0, 0]);
  });
});

describe("weekend difference", () => {
  it("says lower or higher", () => {
    expect(weekendDiff(100, 55)).toBe("weekends 45% lower");
    expect(weekendDiff(100, 130)).toBe("weekends 30% higher");
  });
  it("says nothing without a comparison", () => {
    expect(weekendDiff(0, 50)).toBeNull();
    expect(weekendDiff(100, 100)).toBeNull();
  });
});
