import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { StreakCard } from "../src/components/progress/StreakCard";
import { AchievementGrid } from "../src/components/progress/AchievementGrid";
import { WeekCard } from "../src/components/progress/WeekCard";
import { UrgeView } from "../src/components/progress/UrgeCard";
import type { Achievement, Streak, WeekReview } from "../src/lib/types";

const noop = () => {};

const dots = (p: string) => p.split("").map((c) => c === "1");
const focus: Streak = { kind: "focus", days: 4, best: 9, available: true, recent: dots("011111111100101001111") };
const limits: Streak = { kind: "limits", days: 2, best: 6, available: true, recent: dots("110111111000110110011") };

describe("streak cards", () => {
  it("shows the run, the best and 21 dots with a labelled row", () => {
    for (const s of [focus, limits]) {
      const html = renderToStaticMarkup(<StreakCard s={s} />);
      expect(html.match(/data-dot=/g)).toHaveLength(21);
      expect(html).toContain('role="img"');
    }
    const html = renderToStaticMarkup(<StreakCard s={focus} />);
    expect(html).toContain("Focus streak");
    expect(html).toContain("best 9 days");
    expect(html).toContain('aria-label="Last 21 days: 15 with a finished focus session"');
    expect(html).toContain("bg-focus");
    expect(renderToStaticMarkup(<StreakCard s={limits} />)).toContain("bg-ok");
  });

  it("rings today, the last dot", () => {
    const html = renderToStaticMarkup(<StreakCard s={focus} />);
    const spans = html.match(/<span data-dot[^>]*>/g)!;
    expect(spans[20]).toContain("ring-1");
    expect(spans[19]).not.toContain("ring-1");
  });

  it("points to Guardrails when no daily limit is set, with no dots", () => {
    const html = renderToStaticMarkup(<StreakCard s={{ kind: "limits", days: 0, best: 0, available: false, recent: Array(21).fill(false) }} />);
    expect(html).toContain("Set a daily limit to start this streak");
    expect(html).toContain("Open Guardrails");
    expect(html).not.toContain("data-dot");
  });
});

const week = (over: Partial<WeekReview> = {}): WeekReview => ({
  from: "2026-11-30",
  to: "2026-12-06",
  partial: true,
  activeSecs: 12 * 3600,
  prevActiveSecs: 13.6 * 3600,
  productiveSecs: 5.6 * 3600,
  prevProductiveSecs: 4.8 * 3600,
  distractingSecs: 2.4 * 3600,
  prevDistractingSecs: 3.6 * 3600,
  focusSecs: 2.4 * 3600,
  focusSessions: 4,
  urgesResisted: 7,
  urges: 12,
  bestDay: ["2026-12-01", 4 * 3600 + 1200],
  changes: [
    { name: "Gaming", secs: 7200, prevSecs: 14400, pct: -50 },
    { name: "Social Media", secs: 9000, prevSecs: 7200, pct: 25 },
  ],
  goalMins: 420,
  ...over,
});

describe("week card", () => {
  it("shows five tiles with deltas, highlights and the goal box for this week", () => {
    const html = renderToStaticMarkup(<WeekCard r={week()} showingLast={false} onToggle={noop} onGoal={noop} />);
    expect(html).toContain("This week so far");
    for (const label of ["On screen", "Productive", "Distracting", "Focused", "Urges let go"]) expect(html).toContain(label);
    expect(html).toContain("12% less");
    expect(html).toContain("17% more");
    expect(html).toContain("7 of 12");
    expect(html).toContain("4 sessions");
    expect(html).toContain("Biggest cut: Gaming, down 50% (2h)");
    expect(html).toContain("Week goal: distracting time under 7h");
    expect(html).toContain("2h 24m used · 4h 36m left");
    expect(html).toContain(">Change<");
    expect(html).toContain('aria-pressed="false"');
    expect(html).toContain("Last week&#x27;s review");
  });

  it("says how far over the goal in the distraction colour", () => {
    const html = renderToStaticMarkup(<WeekCard r={week({ goalMins: 60 })} showingLast={false} onToggle={noop} onGoal={noop} />);
    expect(html).toContain("1h 24m over");
    expect(html).toContain("bg-distraction");
  });

  it("offers to set a goal when there is none, and shows no percent without a previous week", () => {
    const html = renderToStaticMarkup(
      <WeekCard r={week({ goalMins: null, prevActiveSecs: 0, bestDay: null, changes: [] })} showingLast={false} onToggle={noop} onGoal={noop} />,
    );
    expect(html).toContain("Set a goal for the week");
    expect(html).toContain("—");
    expect(html).not.toContain("Best day");
  });

  it("shows last week without goal editing, and the toggle back", () => {
    const html = renderToStaticMarkup(<WeekCard r={week({ partial: false, goalMins: null })} showingLast onToggle={noop} />);
    expect(html).toContain("Last week");
    expect(html).toContain("Back to this week");
    expect(html).toContain('aria-pressed="true"');
    expect(html).not.toContain("Set a goal");
    expect(html).not.toContain(">Change<");
  });
});

describe("urges card", () => {
  const top = [
    { name: "youtube.com", kind: "site" as const, count: 6 },
    { name: "Steam", kind: "app" as const, count: 4 },
    { name: "reddit.com", kind: "site" as const, count: 2 },
    { name: "x.com", kind: "site" as const, count: 1 },
  ];
  it("shows how urges ended and the top three reached for", () => {
    const html = renderToStaticMarkup(<UrgeView u={{ blocked: 5, resisted: 7, opened: 0, top, days: [] }} />);
    expect(html).toContain('aria-label="12 urges: 5 blocked, 7 let go, 0 opened anyway"');
    expect(html).toMatch(/Blocked <span[^>]*>5</);
    expect(html).toMatch(/Let go <span[^>]*>7</);
    expect(html).toMatch(/Opened anyway <span[^>]*>0</);
    expect(html).toContain("What you reached for most");
    expect(html).toContain("youtube.com");
    expect(html).toContain("reddit.com");
    expect(html).not.toContain("x.com");
  });

  it("says so in one line when there were none", () => {
    const html = renderToStaticMarkup(<UrgeView u={{ blocked: 0, resisted: 0, opened: 0, top: [], days: [] }} />);
    expect(html).toBe('<p class="text-sm text-muted">No urges this week.</p>');
  });
});

describe("achievements", () => {
  const a = (id: string, earned: boolean, progress: number): Achievement => ({ id, title: id, detail: `${id} detail`, earned, progress });
  it("counts earned ones in the header and dims those not started", () => {
    const list = [a("one", true, 1), a("two", true, 1), a("three", false, 0.5), a("four", false, 0)];
    const html = renderToStaticMarkup(<AchievementGrid achievements={list} />);
    expect(html).toContain("2 of 4");
    expect(html.match(/opacity-60/g)).toHaveLength(1);
    expect(html).toContain("width:50%");
  });
});
