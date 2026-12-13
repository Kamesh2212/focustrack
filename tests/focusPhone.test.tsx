import { describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PageContext } from "../src/lib/nav";
import { sessionGoal, whenLabel } from "../src/lib/sessions";
import Focus from "../src/pages/Focus";
import { HistoryList } from "../src/components/session/HistoryList";
import { SessionGoalCard } from "../src/components/session/SessionGoalCard";
import type { FocusEvent, FocusRecord, GoalStatus } from "../src/lib/types";

vi.stubGlobal("window", { location: { hash: "" } });
vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {} });

const render = (node: ReactNode, phone = true) =>
  renderToStaticMarkup(<PageContext.Provider value={{ page: "focus", phone }}>{node}</PageContext.Provider>);

const rec = (over: Partial<FocusRecord>): FocusRecord => ({
  id: 1, label: "Deep work", mode: "focus", subject: null, goalText: null, goalId: null, day: "2026-12-04",
  start: "2026-12-04 20:30:00", end: "2026-12-04 20:49:00", plannedSecs: 3000, actualSecs: 1140, completed: false, paused: false, ...over,
});

const goal = (over: Partial<GoalStatus>): GoalStatus => ({
  id: 4, kind: "min_focus_sessions", categoryId: null, category: null, color: "", target: 3, title: null,
  enabled: true, current: 2, state: "in_progress", label: "Complete 3 focus sessions", byDevice: [], ...over,
});

describe("Sessions on a phone", () => {
  const html = render(<Focus />);

  it("is one column: goal, history with filters, interruptions", () => {
    const at = ["Daily session goal", ">History<", 'aria-label="Kind"', ">Interruptions<"].map((p) => html.indexOf(p));
    expect(at).not.toContain(-1);
    expect(at).toEqual([...at].sort((a, b) => a - b));
    expect(html).not.toContain("<table");
    expect(html).not.toContain("lg:col-span");
  });

  it("has 44px controls", () => {
    expect(html).not.toContain(" h-8 ");
    expect(html).not.toContain(" h-9");
  });

  it("says when there is no history and no interruption", () => {
    expect(html).toContain("Finished sessions show up here.");
    expect(html).toContain("None in this range.");
  });

  it("leaves desktop as it was", () => {
    const desk = render(<Focus />, false);
    expect(desk).toContain('aria-label="All sessions"');
    expect(desk).toContain(">Daily goals<");
    expect(desk).not.toContain("Daily session goal");
    expect(desk).not.toContain(">History<");
    expect(desk).not.toContain("h-11");
  });
});

describe("phone history rows", () => {
  const quit: FocusEvent = { at: "2026-12-04 20:49:30", kind: "quit", label: "Deep work" };

  it.each([
    ["completed", rec({ completed: true }), []],
    ["ended early", rec({}), []],
    ["paused", rec({ paused: true }), []],
    ["interrupted", rec({}), [quit]],
  ] as const)("shows %s with done against planned", (outcome, r, events) => {
    const out = render(<HistoryList items={[r]} events={[...events]} />);
    expect(out).toContain(`· ${outcome}</p>`);
    expect(out).toContain("19m / 50m");
  });

  it("truncates a long name", () => {
    expect(render(<HistoryList items={[rec({ label: "x".repeat(200) })]} events={[]} />)).toContain('class="truncate text-sm"');
  });
});

describe("daily session goal", () => {
  it("shows today's progress and a change button", () => {
    const out = render(<SessionGoalCard goal={goal({})} onSaved={() => {}} />);
    expect(out).toContain("2 of 3 today");
    expect(out).toContain(">Change<");
  });

  it("offers to set one when there is none", () => {
    expect(render(<SessionGoalCard onSaved={() => {}} />)).toContain(">Set goal<");
  });

  it("prefers the goal that is on", () => {
    expect(sessionGoal([goal({ id: 1, enabled: false }), goal({ id: 2 })])?.id).toBe(2);
    expect(sessionGoal([goal({ id: 1, enabled: false })])?.id).toBe(1);
    expect(sessionGoal([goal({ kind: "custom" })])).toBeUndefined();
  });

  it("names recent days", () => {
    expect(whenLabel("2026-12-13", "2026-12-13")).toBe("Today");
    expect(whenLabel("2026-12-12", "2026-12-13")).toBe("Yesterday");
    expect(whenLabel("2026-11-20", "2026-12-13")).toMatch(/20/);
  });
});
