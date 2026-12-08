import { describe, expect, it } from "vitest";
import { greeting, ribbonHours } from "../src/lib/today";

describe("Today's heading", () => {
  it("says what's left of Focus first while it blocks", () => {
    expect(greeting(19, 3900, 0)).toBe("Good evening. 1h 5m of focus to go.");
  });

  it("otherwise says how much focus there has been", () => {
    expect(greeting(9, null, 3000)).toBe("Good morning. 50m of focus so far.");
    expect(greeting(14, 0, 3000)).toBe("Good afternoon. 50m of focus so far.");
  });

  it("has a plain line before any focus", () => {
    expect(greeting(2, null, 30)).toBe("Good night. Ready when you are.");
  });
});

describe("day ribbon", () => {
  const hourly = Array.from({ length: 24 }, () => 0);

  it("starts at 06:00 and ends at the current hour", () => {
    const h = [...hourly];
    h[9] = 1200;
    const r = ribbonHours(h, 11);
    expect(r[0]).toEqual({ hour: 6, secs: 0 });
    expect(r.at(-1)).toEqual({ hour: 11, secs: 0 });
    expect(r).toHaveLength(6);
  });

  it("starts earlier when the day started earlier", () => {
    const h = [...hourly];
    h[4] = 600;
    expect(ribbonHours(h, 8)[0]).toEqual({ hour: 4, secs: 600 });
  });

  it("shows just the hours so far after midnight", () => {
    expect(ribbonHours(hourly, 1).map((x) => x.hour)).toEqual([0, 1]);
  });
});
