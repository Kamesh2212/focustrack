import { describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PageContext } from "../src/lib/nav";
import { entrySpan, recentStudy, splitTasks, streakText } from "../src/lib/study";
import Study from "../src/pages/Study";
import { ChallengeResults } from "../src/components/study/ChallengeResults";
import { FormActions } from "../src/components/study/shared";
import type { FocusRecord, StudyTask } from "../src/lib/types";

const data = vi.hoisted(() => ({
  study: {
    subjects: [{ id: "s1", name: "Algorithms", color: "#000", icon: "x", weeklyGoalMins: 300, archived: false, aliases: [], deleted: false, todaySecs: 0, weekSecs: 11400, totalSecs: 20000 }],
    tasks: [{ id: "t1", subjectId: "s1", title: "Trees practice", due: null, notes: "", doneAt: null, deleted: false, totalSecs: 0 }],
    entries: [],
    todaySecs: 2400,
    weekSecs: 18600,
    weekTrackedSecs: 18600,
    weekManualSecs: 0,
    streakDays: 6,
    bestStreak: 11,
    days: [],
  },
  challenges: {
    tracks: [{ id: "leetcode", name: "LeetCode", topics: [], count: 10 }],
    active: null,
    history: [
      { id: "c1", track: "leetcode", item: "a", title: "Level Order Traversal", difficulty: "medium", topics: [], url: "u", start: "2026-12-02 18:00:00", end: "2026-12-02 18:18:00", limitMins: 30, outcome: "accepted", verified: true, device: "d2", last: null, unlock: null },
    ],
  },
}));

vi.mock("../src/lib/api", () => ({
  api: {
    study: () => data.study,
    challenges: () => data.challenges,
    syncDevices: () => [{ id: "d2", name: "Laptop", current: false }],
    resources: () => [{ id: 1, title: "Docs", url: "https://a.b", subject: null }],
    focus: () => ({ active: null, history: [] }),
    studyTime: () => [0, 0],
  },
}));
vi.mock("../src/lib/hooks", async (original) => ({
  ...(await original<object>()),
  useLoad: (fn: () => unknown) => ({ data: fn(), error: null, reload: () => {} }),
}));
vi.stubGlobal("window", { location: { hash: "" } });

const render = (node: ReactNode, phone = true) =>
  renderToStaticMarkup(<PageContext.Provider value={{ page: "study", phone }}>{node}</PageContext.Provider>);

describe("Study on a phone", () => {
  const html = render(<Study />);

  it("is one column in the designed order", () => {
    const at = ["Streak 6 days · best 11", "Start studying", ">Subjects<", ">Tasks<", ">LeetCode challenges<", ">Last 14 days<", "Add time by hand", "Saved links", ">Recent sessions<"].map((p) => html.indexOf(p));
    expect(at).not.toContain(-1);
    expect(at).toEqual([...at].sort((a, b) => a - b));
    expect(html).not.toContain("lg:col-span");
  });

  it("can add subjects and tasks, and tick a task", () => {
    expect(html).toContain("Add subject");
    expect(html).toContain("Add task");
    expect(html).toContain('aria-label="Mark Trees practice as done"');
    expect(html).toContain("3h 10m of 5h this week");
  });

  it("keeps time by hand and links behind rows", () => {
    expect(html.match(/aria-expanded="false"/g)).toHaveLength(2);
    expect(html).toContain("1 resource<");
  });

  it("shows challenges read-only", () => {
    const card = render(<ChallengeResults />);
    expect(card).toContain("on Laptop");
    expect(card).toContain("Challenges run on your computer");
    expect(card).not.toContain("<button");
    expect(html).not.toContain("Random challenge");
  });

  it("has 44px controls", () => {
    expect(html).not.toContain(" h-8 ");
    expect(html).not.toContain(" h-9");
  });

  it("offers Delete inside an edit form", () => {
    const actions = <FormActions onSave={() => {}} onCancel={() => {}} onDelete={() => {}} />;
    expect(render(actions)).toContain(">Delete<");
    expect(render(actions, false)).not.toContain(">Delete<");
  });
});

describe("Study on desktop", () => {
  const html = render(<Study />, false);

  it("keeps two columns, row buttons and challenges", () => {
    expect(html).toContain("lg:col-span-7");
    expect(html).toContain('aria-label="Edit Algorithms"');
    expect(html).toContain('aria-label="Delete Trees practice"');
    expect(html).toContain("Study this");
    expect(html).toContain("Random challenge");
    expect(html).toContain(">Streak<");
    expect(html).not.toContain("aria-expanded");
  });
});

describe("study rules", () => {
  const task = (id: string, due: string | null, doneAt: string | null = null) => ({ id, title: id, due, doneAt }) as StudyTask;

  it("sorts open tasks by due date and finished ones latest first", () => {
    const { open, done } = splitTasks([task("none", null), task("late", "2026-12-20"), task("soon", "2026-12-15"), task("old", null, "2026-12-01"), task("new", null, "2026-12-10")]);
    expect(open.map((t) => t.id)).toEqual(["soon", "late", "none"]);
    expect(done.map((t) => t.id)).toEqual(["new", "old"]);
  });

  it("carries an end past midnight into the next day", () => {
    expect(entrySpan("2026-12-31", "23:00", "00:30")).toEqual({ start: "2026-12-31 23:00:00", end: "2027-01-01 00:30:00" });
    expect(entrySpan("2026-12-31", "10:00", "11:00").end).toBe("2026-12-31 11:00:00");
  });

  it("lists the four latest study sessions", () => {
    const rec = (id: number, mode: "focus" | "study") => ({ id, mode, start: `2026-12-0${id} 10:00:00` }) as FocusRecord;
    const list = recentStudy([rec(1, "study"), rec(2, "focus"), rec(3, "study"), rec(4, "study"), rec(5, "study"), rec(6, "study")]);
    expect(list.map((r) => r.id)).toEqual([6, 5, 4, 3]);
  });

  it("words the streak", () => {
    expect(streakText(1, 11)).toBe("Streak 1 day · best 11");
  });

});
