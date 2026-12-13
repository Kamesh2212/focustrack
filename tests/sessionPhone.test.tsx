import { describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PageContext } from "../src/lib/nav";
import { PRESETS, formPlan, heldBackLabel } from "../src/lib/session";
import NewSession from "../src/pages/NewSession";
import { ActiveSession } from "../src/components/session/ActiveSession";
import { PhoneStarter } from "../src/components/session/PhoneStarter";
import type { FocusStatus } from "../src/lib/types";
import { useSessionForm, type SessionForm } from "../src/components/session/useSessionForm";

vi.stubGlobal("window", { location: { hash: "" } });
vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {} });

const render = (node: ReactNode, phone: boolean) =>
  renderToStaticMarkup(<PageContext.Provider value={{ page: "session", phone }}>{node}</PageContext.Provider>);

const inOrder = (html: string, parts: string[]) => {
  const at = parts.map((p) => html.indexOf(p));
  expect(at).not.toContain(-1);
  expect(at).toEqual([...at].sort((a, b) => a - b));
};

function Filled({ over }: { over: Partial<SessionForm> }) {
  const form = useSessionForm("study", () => {});
  return <PhoneStarter form={{ ...form, ...over }} />;
}

describe("New session on a phone", () => {
  const html = render(<NewSession />, true);

  it("has Back, then every part in the designed order", () => {
    expect(html).toContain("<details");
    inOrder(html, ['aria-label="Back to Today"', 'aria-label="Kind"', ">Plan<", ">What<", ">Held back<", ">Ending early<", ">Focus music<", "Start focusing"]);
    expect(html).toContain("Edit profiles");
  });

  it("offers other devices as switches when signed in", () => {
    const device = { id: "d1", name: "Laptop", platform: "Windows", online: true } as SessionForm["others"][number];
    const out = render(<Filled over={{ signedIn: true, others: [device] }} />, true);
    expect(out).toContain('aria-label="Also run on Laptop"');
    expect(out).toContain('role="switch"');
  });

  it("shows the profile's rule for ending early", () => {
    const profile = { id: 3, name: "Deep Focus", mode: "block", endEarly: "strict", unblockOnBreaks: false } as SessionForm["profile"];
    expect(render(<Filled over={{ profile }} />, true)).toContain("1-minute wait");
  });
});

describe("New session on desktop", () => {
  const html = render(<NewSession />, false);

  it("keeps its cards and summary", () => {
    expect(html).toContain("about to start");
    inOrder(html, ['aria-label="Kind"', ">Plan<", "What you&#x27;ll work on", ">Blocking<", "Focus music", 'aria-label="Summary"', "about to start"]);
    expect(html).not.toContain("<details");
  });
});

describe("what a new session sends", () => {
  const base = { timing: PRESETS[0], preset: PRESETS[0], name: "", subject: " Maths ", goalText: " Read ", profileId: 1, openGoals: [{ id: 5, label: "Read" }], task: null };

  it("names a study session after its subject and links the goal", () => {
    expect(formPlan({ ...base, mode: "study" })).toEqual({
      focusMins: 25, breakMins: 5, longBreakMins: 15, rounds: 4, label: "Maths", profileId: 1, mode: "study",
      subject: "Maths", goalText: "Read", goalId: 5, task: null, taskTitle: null,
    });
  });

  it("drops the subject for focus and names it after the plan", () => {
    expect(formPlan({ ...base, mode: "focus" })).toMatchObject({ label: "Pomodoro", subject: null });
  });

  it("counts what is held back or allowed", () => {
    const app = { name: "Steam" } as never;
    expect(heldBackLabel({ mode: "block", blockedApps: [app], blockedSites: ["a.com", "b.com"], allowedApps: [], allowedSites: [] })).toBe("1 app and 2 sites held back");
    expect(heldBackLabel({ mode: "allow_only", blockedApps: [], blockedSites: [], allowedApps: [app], allowedSites: [] })).toBe("Only 1 app and 0 sites allowed");
  });
});

const running = {
  label: "Trees practice", mode: "study", subject: "Algorithms", goalText: null, phase: "focus", round: 2, rounds: 4,
  startedAt: "2026-12-13 18:00:00", endsAt: "2026-12-13 18:25:00", planEndsAt: "2026-12-13 19:55:00", remainingSecs: 900, totalSecs: 1500,
  profileName: "Deep Focus", blocking: true, endEarly: "strict", stopWaitSecs: null, paused: true, canPause: true, run: null,
  preview: { mode: "block", blockedApps: [{ name: "Steam" }], blockedSites: ["x.com"], allowedApps: [], allowedSites: [] },
  plan: { focusMins: 25, breakMins: 5, longBreakMins: 15, rounds: 4, taskTitle: null },
} as unknown as FocusStatus;

const session = (phone: boolean) => render(<ActiveSession f={running} stopPhrase="I am done" onChange={() => {}} />, phone);

describe("running session on a phone", () => {
  const html = session(true);

  it("has the timer, held back, music, note, then Pause and End early", () => {
    expect(html).not.toContain("mini timer");
    inOrder(html, ['role="timer"', "Round 2 of 4", "1 app and 1 site held back", 'aria-label="Play music"', ">Notes<", "Resume", "End early…"]);
  });

  it("keeps the strict rule", () => {
    expect(html).toContain("Ending early asks you to type “I am done”, after a minute&#x27;s wait.");
  });
});

describe("running session on desktop", () => {
  it("keeps the mini timer and its sidebar", () => {
    const html = session(false);
    expect(html).toContain("Shrink to mini timer");
    inOrder(html, ['aria-label="Timer"', "Shrink to mini timer", 'aria-label="During this session"', ">Held back<", ">Notes<", 'aria-label="Play music"']);
    expect(html).not.toContain("<details");
  });
});
