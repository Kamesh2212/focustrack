import { beforeAll, describe, expect, it } from "vitest";

type Limit = { name: string; limitSecs: number; period: string; reach: string };
type Text = {
  fmtLimit: (secs: number) => string;
  chipText: (limit: Limit | null) => string;
  focusChip: (end: Date | null) => string;
  headline: (domain: string, period?: string) => string;
  whenText: (period?: string) => string;
  extendLabel: (left: number, perDay: number) => string | null;
  quoteLine: (q: { text: string; author: string }) => string;
};
let t: Text;

beforeAll(async () => {
  // A plain script, as the browser loads it: it sets globalThis.FocusTrackBlockedText.
  // @ts-expect-error no types for the extension's scripts
  await import("../extension/blockedText.js");
  t = (globalThis as unknown as { FocusTrackBlockedText: Text }).FocusTrackBlockedText;
});

const day: Limit = { name: "youtube.com", limitSecs: 3600, period: "day", reach: "all" };

describe("blocked page: words", () => {
  it("formats a limit in hours and minutes", () => {
    expect(t.fmtLimit(3600)).toBe("1h");
    expect(t.fmtLimit(2700)).toBe("45m");
    expect(t.fmtLimit(5400)).toBe("1h 30m");
    expect(t.fmtLimit(0)).toBe("0m");
  });

  it("names the limit in the chip", () => {
    expect(t.chipText(day)).toBe("Daily limit reached · 1h on all devices");
    expect(t.chipText({ ...day, period: "week", limitSecs: 18000 })).toBe("Weekly limit reached · 5h on all devices");
    expect(t.chipText({ ...day, reach: "device", limitSecs: 4500 })).toBe("Daily limit reached · 1h 15m on this device");
    expect(t.chipText(null)).toBe("Daily limit reached");
  });

  it("shows a focus session's end time", () => {
    expect(t.focusChip(new Date(2026, 11, 8, 14, 30))).toBe("Focus session · until 14:30");
    expect(t.focusChip(new Date(2026, 11, 8, 9, 5))).toBe("Focus session · until 09:05");
    expect(t.focusChip(null)).toBe("Focus session");
    expect(t.focusChip(new Date("nonsense"))).toBe("Focus session");
  });

  it("says when the site opens again", () => {
    expect(t.headline("youtube.com", "day")).toBe("youtube.com is done for today");
    expect(t.headline("youtube.com", "week")).toBe("youtube.com is done for this week");
    expect(t.headline("youtube.com")).toBe("youtube.com is done for today");
    expect(t.whenText("day")).toBe("Opens again at midnight.");
    expect(t.whenText("week")).toBe("Opens again on Monday.");
    expect(t.whenText()).toBe("Opens again at midnight.");
  });

  it("labels, disables or hides the +15 min button", () => {
    expect(t.extendLabel(1, 2)).toBe("+15 min · 1 of 2 left today");
    expect(t.extendLabel(0, 2)).toBe("No +15 min left today");
    expect(t.extendLabel(0, 0)).toBeNull();
  });

  it("puts the quote on one line", () => {
    expect(t.quoteLine({ text: "Done is better.", author: "Someone" })).toBe("“Done is better.” · Someone");
  });
});
