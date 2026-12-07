import { describe, expect, it, vi } from "vitest";
import { PRESETS, clearStudyPick, planBlocks, planMinutes, profileSummary, rememberedMode, studyPick, studySubject } from "../src/lib/session";
import { isSubpage, pageFrom, placeOf } from "../src/lib/nav";

const pomodoro = PRESETS[0];

describe("session plan", () => {
  it("puts short breaks between rounds, none after the last", () => {
    expect(planBlocks(pomodoro).map((b) => `${b.kind[0]}${b.mins}`)).toEqual(["f25", "b5", "f25", "b5", "f25", "b5", "f25"]);
    expect(planMinutes(pomodoro)).toBe(115);
  });

  it("takes the long break after every 4th round", () => {
    const blocks = planBlocks({ ...pomodoro, rounds: 6 });
    expect(blocks[7]).toEqual({ kind: "break", mins: 15 });
    expect(planMinutes({ ...pomodoro, rounds: 6 })).toBe(6 * 25 + 4 * 5 + 15);
  });

  it("is one block for a single round", () => {
    expect(planBlocks({ focusMins: 50, breakMins: 5, longBreakMins: 0, rounds: 1 })).toEqual([{ kind: "focus", mins: 50 }]);
  });
});

describe("profile summary", () => {
  const p = { mode: "block" as const, categories: [] as string[], apps: [] as string[], sites: [] as string[] };

  it("counts what a profile blocks", () => {
    expect(profileSummary({ ...p, categories: ["Gaming"], apps: ["Steam", "Epic"], sites: ["a.com"] })).toBe("1 category · 2 apps · 1 site");
    expect(profileSummary({ ...p, categories: ["Gaming", "Social Media"] })).toBe("2 categories");
  });

  it("says so when it blocks nothing, or allows only a list", () => {
    expect(profileSummary(p)).toBe("Nothing yet");
    expect(profileSummary({ ...p, mode: "allow_only", sites: ["a.com"] })).toBe("Allow-list only");
  });
});

describe("New session address", () => {
  it("opens under Today without a tab of its own", () => {
    expect(pageFrom("session")).toBe("session");
    expect(isSubpage("session")).toBe(true);
    expect(placeOf("session").id).toBe("today");
  });

  it("ignores names that are only on Object's prototype", () => {
    expect(pageFrom("constructor")).toBeNull();
  });
});

describe("studySubject", () => {
  it("opens New session as a study session for the subject, with no task", () => {
    const store = new Map<string, string>();
    const events: unknown[] = [];
    vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) });
    vi.stubGlobal("window", { dispatchEvent: (e: CustomEvent) => events.push(e.detail) });
    studySubject("Maths");
    expect(studyPick()).toEqual({ subject: "Maths", taskId: "" });
    expect(rememberedMode()).toBe("study");
    expect(events).toEqual(["session"]);
    clearStudyPick();
    vi.unstubAllGlobals();
  });
});
