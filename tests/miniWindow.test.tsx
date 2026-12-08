import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { Challenge, FocusStatus } from "../src/lib/types";

const ok = () => vi.fn<() => Promise<null>>(() => Promise.resolve(null));
const api = {
  pauseFocus: ok(),
  unpauseFocus: ok(),
  stopFocus: ok(),
  showMainWindow: ok(),
  openUrl: ok(),
  finishChallenge: ok(),
};
vi.mock("../src/lib/api", () => ({ api, isTauri: false }));

const { ChallengeView, FocusView, challengeActions, focusActions, shownView } = await import("../src/pages/Mini");

const stamp = (ms: number) => {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
};

const focus = (over: Partial<FocusStatus> = {}): FocusStatus =>
  ({
    label: "Trees practice", mode: "study", subject: null, goalText: "Finish chapter 3", phase: "focus", round: 2, rounds: 4,
    startedAt: stamp(Date.now()), endsAt: stamp(Date.now() + 14 * 60_000), planEndsAt: stamp(Date.now() + 90 * 60_000),
    remainingSecs: 840, totalSecs: 1500, profileName: null, blocking: false, preview: null, endEarly: "allow", stopWaitSecs: null,
    plan: { taskTitle: null }, run: null, paused: false, canPause: true, ...over,
  }) as FocusStatus;

const challenge = (over: Partial<Challenge> = {}): Challenge => ({
  id: "c1", track: "leetcode", item: "number-of-islands", title: "Number of Islands", difficulty: "medium", topics: ["Graphs"],
  url: "https://leetcode.com/problems/number-of-islands/", start: stamp(Date.now() - 11 * 60_000), end: null, limitMins: 30,
  outcome: "running", verified: false, device: "this-pc", last: null, unlock: null, ...over,
});

const noop = () => {};

beforeEach(() => Object.values(api).forEach((f) => f.mockClear()));

describe("mini timer: focus view", () => {
  it("shows the session label, the time, the round and every control", () => {
    const html = renderToStaticMarkup(<FocusView f={focus()} reload={noop} />);
    expect(html).toContain("Trees practice");
    expect(html).toContain("round 2 of 4");
    expect(html).toMatch(/role="timer" aria-live="off" aria-label="Time left 1[34]:\d\d"/);
    expect(html).toContain('aria-label="Open FocusTrack"');
    expect(html).toContain('aria-label="Hide timer"');
    for (const label of ["Pause", "End", "Music"]) expect(html).toContain(label);
    expect(html).toContain("bg-focus");
  });

  it("names a paused session and offers Resume", () => {
    const html = renderToStaticMarkup(<FocusView f={focus({ paused: true, canPause: false })} reload={noop} />);
    expect(html).toContain("Paused · Trees practice");
    expect(html).toContain("Resume");
  });

  it("pauses, and ends only when the profile allows it", async () => {
    await focusActions(focus(), noop).togglePause();
    expect(api.pauseFocus).toHaveBeenCalledOnce();
    await focusActions(focus({ paused: true }), noop).togglePause();
    expect(api.unpauseFocus).toHaveBeenCalledOnce();

    await focusActions(focus({ endEarly: "allow" }), noop).end();
    expect(api.stopFocus).toHaveBeenCalledWith("");
    await focusActions(focus({ endEarly: "strict" }), noop).end();
    expect(api.stopFocus).toHaveBeenCalledOnce();
    expect(api.showMainWindow).toHaveBeenCalledOnce();
  });

  it("truncates a long label and keeps it in the title", () => {
    const long = "Revising for the algorithms and data structures final exam";
    const html = renderToStaticMarkup(<FocusView f={focus({ label: long })} reload={noop} />);
    expect(html).toContain(`title="${long}"`);
    expect(html).toContain("truncate");
  });
});

describe("mini timer: challenge view", () => {
  it("shows the difficulty, problem, time of the limit and the helper", () => {
    const html = renderToStaticMarkup(<ChallengeView c={challenge()} reload={noop} />);
    expect(html).toContain("Challenge · Medium");
    expect(html).toContain("Number of Islands");
    expect(html).toContain("of 30m");
    expect(html).toContain("bg-distraction");
    for (const label of ["Open problem", "Accepted", "Give up"]) expect(html).toContain(label);
    expect(html).toContain("Press Accepted once LeetCode accepts your solution. The timer keeps going if you hide this window.");
  });

  it("leaves out Accepted when solving unlocks an app", () => {
    const html = renderToStaticMarkup(<ChallengeView c={challenge({ unlock: { kind: "app", key: "steam.exe", name: "Steam" } })} reload={noop} />);
    expect(html).not.toContain(">Accepted<");
    expect(html).toContain("Solve it to open Steam");
  });

  it("opens the problem and finishes it as accepted", async () => {
    const c = challenge();
    await challengeActions(c).open();
    expect(api.openUrl).toHaveBeenCalledWith(c.url);
    await challengeActions(c).accept();
    expect(api.finishChallenge).toHaveBeenCalledWith("c1", "accepted");
    await challengeActions(c).giveUp();
    expect(api.finishChallenge).toHaveBeenLastCalledWith("c1", "given_up");
  });
});

describe("mini timer: switching", () => {
  it("shows one timer at a time and toggles to the other", () => {
    expect(shownView("focus", true, true)).toBe("focus");
    expect(shownView("challenge", true, true)).toBe("challenge");
    expect(shownView("challenge", true, false)).toBe("focus");
    expect(shownView("focus", false, true)).toBe("challenge");
    expect(shownView("focus", false, false)).toBeNull();
  });

  it("offers the switch on both views only when both run", () => {
    const both = renderToStaticMarkup(<FocusView f={focus()} other={challenge()} reload={noop} onSwitch={noop} />);
    expect(both).toContain('aria-label="Show the other timer"');
    expect(both).toMatch(/Show the other timer: Number of Islands 1[89]:\d\d/);
    expect(renderToStaticMarkup(<ChallengeView c={challenge()} reload={noop} onSwitch={noop} />)).toContain('aria-label="Show the other timer"');
    expect(renderToStaticMarkup(<FocusView f={focus()} reload={noop} />)).not.toContain("Show the other timer");
  });
});
