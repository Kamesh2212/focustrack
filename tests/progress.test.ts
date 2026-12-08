import { describe, expect, it } from "vitest";
import { delta, dotLabel, goalText, highlights } from "../src/lib/progress";
import type { WeekReview } from "../src/lib/types";

const review = (over: Partial<WeekReview> = {}): WeekReview => ({
  from: "2026-11-30",
  to: "2026-12-06",
  partial: true,
  activeSecs: 0,
  prevActiveSecs: 0,
  productiveSecs: 0,
  prevProductiveSecs: 0,
  distractingSecs: 0,
  prevDistractingSecs: 0,
  focusSecs: 0,
  focusSessions: 0,
  urgesResisted: 0,
  urges: 0,
  bestDay: null,
  changes: [],
  goalMins: null,
  ...over,
});

describe("dotLabel", () => {
  it("counts the days that qualified", () => {
    const recent = "011111111100101001111".split("").map((c) => c === "1");
    expect(dotLabel(recent, "focus")).toBe("Last 21 days: 15 with a finished focus session");
    expect(dotLabel(Array(21).fill(false), "limits")).toBe("Last 21 days: 0 within your limits");
  });
});

describe("delta", () => {
  it("less is good for on-screen and distracting time", () => {
    expect(delta(88, 100, "less")).toEqual({ text: "12% less", tone: "ok" });
    expect(delta(125, 100, "less")).toEqual({ text: "25% more", tone: "distraction" });
  });

  it("more is good for productive time", () => {
    expect(delta(117, 100, "more")).toEqual({ text: "17% more", tone: "ok" });
    expect(delta(50, 100, "more")).toEqual({ text: "50% less", tone: "distraction" });
  });

  it("shows no percent without a previous week", () => {
    expect(delta(3600, 0, "less")).toEqual({ text: "—", tone: "muted" });
    expect(delta(100, 100, "more")).toEqual({ text: "no change", tone: "muted" });
  });
});

describe("goalText", () => {
  it("is null with no goal", () => {
    expect(goalText(null, 3600)).toBeNull();
  });

  it("says what is used and left under the goal", () => {
    const g = goalText(420, 2 * 3600 + 24 * 60)!;
    expect(g.text).toBe("2h 24m used · 4h 36m left");
    expect(g.over).toBe(false);
    expect(Math.round(g.usedPct)).toBe(34);
  });

  it("says how far over, and caps the bar", () => {
    const g = goalText(60, 90 * 60)!;
    expect(g).toEqual({ usedPct: 100, text: "1h 30m used · 30m over", over: true });
  });
});

describe("highlights", () => {
  it("hides lines without data", () => {
    expect(highlights(review())).toEqual([]);
    expect(highlights(review({ changes: [{ name: "Gaming", secs: 10, prevSecs: 5, pct: 100 }] })).map((h) => h.text)).toEqual([
      "Went up: Gaming, up 100%",
    ]);
  });

  it("names the best day, the biggest cut and what went up", () => {
    const h = highlights(
      review({
        bestDay: ["2026-12-01", 4 * 3600 + 1200],
        changes: [
          { name: "Gaming", secs: 7200, prevSecs: 14400, pct: -50 },
          { name: "Social Media", secs: 9000, prevSecs: 7200, pct: 25 },
        ],
      }),
    );
    expect(h).toHaveLength(3);
    expect(h[0].text).toMatch(/^Best day: .+, 4h 20m productive$/);
    expect(h[1]).toEqual({ text: "Biggest cut: Gaming, down 50% (2h)", tone: "ok" });
    expect(h[2]).toEqual({ text: "Went up: Social Media, up 25%", tone: "distraction" });
  });
});
