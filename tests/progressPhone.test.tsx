import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactElement } from "react";
import { PageContext } from "../src/lib/nav";
import Progress from "../src/pages/Progress";
import { GoalPicker, WeekCard } from "../src/components/progress/WeekCard";
import type { Achievement, ProgressData, Streak, UrgeSummary, WeekReview } from "../src/lib/types";

const state = vi.hoisted(() => ({ data: {} as Record<string, unknown> }));

vi.mock("../src/lib/api", () => ({
  api: Object.fromEntries(["progress", "urges"].map((k) => [k, () => state.data[k]])),
}));
vi.mock("../src/lib/hooks", async (original) => ({
  ...(await original<object>()),
  useLoad: (fn: () => unknown) => ({ data: fn(), error: null, reload: () => {}, loading: false }),
}));
vi.stubGlobal("window", { location: { hash: "" } });

const LONG = "a-very-long-website-name-that-never-ends.example.com";

const week = (over: Partial<WeekReview> = {}): WeekReview => ({
  from: "2026-11-30", to: "2026-12-06", partial: true,
  activeSecs: 3600, prevActiveSecs: 7200, productiveSecs: 1800, prevProductiveSecs: 900,
  distractingSecs: 600, prevDistractingSecs: 1200, focusSecs: 900, focusSessions: 1,
  urgesResisted: 2, urges: 3, bestDay: ["2026-12-01", 1800],
  changes: [{ name: LONG, secs: 600, prevSecs: 1200, pct: -50 }], goalMins: 420, ...over,
});
const streaks: Streak[] = [
  { kind: "focus", days: 6, best: 11, available: true, recent: Array(21).fill(true) },
  { kind: "limits", days: 0, best: 0, available: false, recent: Array(21).fill(false) },
];
const achievements: Achievement[] = [
  { id: "a", title: "First focus session", detail: "Finish a focus session.", earned: true, progress: 1 },
  { id: "b", title: "25 hours of focus", detail: "19 of 25 hours focused.", earned: false, progress: 0.76 },
];
const urges: UrgeSummary = { blocked: 23, resisted: 14, opened: 6, top: [{ name: LONG, kind: "site", count: 9 }], days: [] };
const none: UrgeSummary = { blocked: 0, resisted: 0, opened: 0, top: [], days: [] };

const render = (el: ReactElement, phone = true) =>
  renderToStaticMarkup(<PageContext.Provider value={{ page: "progress", phone }}>{el}</PageContext.Provider>);

const page = (phone = true, over: Partial<ProgressData> = {}, u = urges) => {
  state.data = { progress: { streaks, achievements, thisWeek: week(), lastWeek: week({ goalMins: null }), ...over }, urges: u };
  return render(<Progress />, phone);
};

describe("Progress on a phone", () => {
  it("stacks everything the desktop page has", () => {
    const html = page();
    for (const part of [
      ">Progress</h1>", 'aria-label="You pages"', "Focus streak", "Within your limits", "Open Guardrails", "grid-cols-7",
      "This week so far", "Last week&#x27;s review", "On screen", "Productive", "Distracting", "Focused", "Urges let go",
      "Best day", "Biggest cut", "Week goal: distracting time under 7h", ">Change<", "Pause before distractions",
      ">Blocked<", ">Let go<", ">Opened anyway<", ">Top urge<", "What you reached for most", "Counted on this device",
      "1 of 2", "First focus session", "(earned)", "25 hours of focus", "19 of 25 hours focused.", "76%",
    ]) {
      expect(html).toContain(part);
    }
    expect(html).not.toContain("Streaks, your week and achievements");
  });

  it("keeps targets at 44px and long names wrapping or truncated", () => {
    const html = page();
    expect(html).not.toContain("h-[30px]");
    expect(html.match(/min-h-11/g)!.length).toBeGreaterThanOrEqual(3);
    expect(html).toContain(`truncate font-display font-semibold text-lg leading-8">${LONG}`);
    expect(html).toContain("[overflow-wrap:anywhere]");
  });

  it("offers a 44px button to set the week goal, and a 44px picker", () => {
    const card = render(<WeekCard r={week({ goalMins: null })} showingLast={false} onToggle={() => {}} onGoal={() => {}} />);
    expect(card).toMatch(/h-11[^"]*"[^>]*>Set a goal for the week/);
    const picker = render(<GoalPicker current={420} suggested={3600} onGoal={() => {}} onCancel={() => {}} />);
    for (const part of [">Save<", ">Clear goal<", ">Cancel<", "h-11 w-full"]) expect(picker).toContain(part);
    expect(picker).not.toContain("h-9");
  });

  it("copes with no urges and no data for the week", () => {
    const empty = week({ activeSecs: 0, prevActiveSecs: 0, urges: 0, urgesResisted: 0, bestDay: null, changes: [], goalMins: null });
    const html = page(true, { thisWeek: empty }, none);
    expect(html).toContain("No urges this week.");
    expect(html).toContain("Set a goal for the week");
    expect(html).not.toContain("Top urge");
    expect(html).not.toContain("Best day");
  });

  it("is unchanged on desktop", () => {
    const html = page(false);
    for (const part of [
      "Streaks, your week and achievements", "grid-cols-[repeat(21,minmax(0,1fr))]", "text-[44px]", "p-[22px]", "h-[30px]",
      "opened anyway", "What you reached for most", "lg:grid-cols-4",
    ]) {
      expect(html).toContain(part);
    }
    for (const part of ["Top urge", "min-h-11", "grid-cols-7", "col-span-2", "h-11"]) expect(html).not.toContain(part);
  });
});
