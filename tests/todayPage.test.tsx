import { describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PageContext } from "../src/lib/nav";
import Today from "../src/pages/Today";
import { GoalDialog } from "../src/components/goals/GoalDialog";
import { PhoneGoalRow } from "../src/components/goals/GoalRow";
import { LimitsWidget } from "../src/components/limits/LimitsWidget";
import type { GoalStatus, LimitStatus } from "../src/lib/types";

vi.stubGlobal("window", { location: { hash: "" } });
vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {} });

const render = (node: ReactNode, phone: boolean) =>
  renderToStaticMarkup(<PageContext.Provider value={{ page: "dashboard", phone }}>{node}</PageContext.Provider>);

const goal = (over: Partial<GoalStatus>): GoalStatus => ({
  id: 1,
  kind: "max_category",
  categoryId: 1,
  category: "Social Media",
  color: "#000",
  title: null,
  label: "Social under 30m",
  target: 1800,
  current: 2040,
  state: "exceeded",
  enabled: true,
  byDevice: [],
  ...over,
});

const limit = (over: Partial<LimitStatus>) =>
  ({ id: 1, name: "instagram.com", label: null, action: "block", enabled: true, dailyLimitSecs: 60, extraSecs: 0, usedSecs: 60, warnPct: 80, reach: "device", period: "day", ...over }) as LimitStatus;

describe("Today on a phone", () => {
  const html = render(<Today />, true);

  it("is titled Today, with the date above it", () => {
    expect(html).toMatch(/<p[^>]*>[^<]*\d[^<]*<\/p><h1[^>]*>Today<\/h1>/);
  });

  it("is one column in the designed order", () => {
    const parts = ['aria-label="Focus"', ">Right now<", ">Your day<", ">Screen time<", ">Studied<", ">Goals<", ">Limits today<", ">Quick note<", ">This week<"];
    const at = parts.map((p) => html.indexOf(p));
    expect(at).not.toContain(-1);
    expect(at).toEqual([...at].sort((a, b) => a - b));
  });

  it("keeps every action", () => {
    for (const text of ['aria-label="Session length"', 'aria-label="Session type"', 'aria-label="Blocks"', "Start focusing", "Customize", "Add goal", "New to-do", "Guardrails", "All notes", "Save note", "See Insights"]) {
      expect(html).toContain(text);
    }
  });
});

describe("Today on desktop", () => {
  const html = render(<Today />, false);

  it("keeps the greeting and its one day card", () => {
    expect(html).toMatch(/<h1[^>]*>Good /);
    expect(html).toContain("Your day, hour by hour");
    expect(html).not.toContain(">Right now<");
    expect(html).not.toContain(">This week<");
    expect(html.indexOf('aria-label="Session type"')).toBeLessThan(html.indexOf('aria-label="Session length"'));
  });
});

describe("goals and limits on a phone", () => {
  it("shows an over goal, and ticks off a to-do", () => {
    expect(render(<PhoneGoalRow g={goal({})} onToggle={() => {}} onEdit={() => {}} />, true)).toContain(">Over<");
    const todo = render(<PhoneGoalRow g={goal({ kind: "custom", state: "in_progress", label: "Read" })} onToggle={() => {}} onEdit={() => {}} />, true);
    expect(todo).toContain('aria-label="Tick off: Read"');
    expect(todo).toContain("Edit goal: ");
  });

  it("adds 15 minutes to a used-up limit, on phones only", () => {
    expect(render(<LimitsWidget limits={[limit({})]} />, true)).toContain("+15 min");
    expect(render(<LimitsWidget limits={[limit({ action: "notify" })]} />, true)).not.toContain("+15 min");
    expect(render(<LimitsWidget limits={[limit({})]} />, false)).not.toContain("+15 min");
  });

  it("shows a to-do's state in its editor, not a box that does nothing", () => {
    const g = goal({ kind: "custom", label: "Read", state: "in_progress" });
    const dialog = (phone: boolean) => render(<GoalDialog goal={g} reminder="" onClose={() => {}} onSaved={() => {}} />, phone);
    expect(dialog(true)).toContain("Read: not done yet");
    expect(dialog(false)).toContain('type="checkbox"');
  });

  it("edits with chips and per-device time, without a Cancel button", () => {
    const g = goal({ byDevice: [{ id: "a", name: "This phone", current: 1560 }, { id: "b", name: "Laptop", current: 480 }] });
    const dialog = (phone: boolean) => render(<GoalDialog goal={g} reminder="" onClose={() => {}} onSaved={() => {}} />, phone);
    expect(dialog(true)).toContain("Category at most");
    expect(dialog(true)).toContain("Today per device");
    expect(dialog(true)).not.toContain(">Cancel<");
    expect(dialog(false)).toContain(">Cancel<");
    expect(dialog(false)).not.toContain("Today per device");
  });
});
