import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { StreakCard } from "../src/components/progress/StreakCard";
import { AchievementGrid } from "../src/components/progress/AchievementGrid";
import type { Achievement, Streak } from "../src/lib/types";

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
