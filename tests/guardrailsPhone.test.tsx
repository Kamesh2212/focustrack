import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PageContext } from "../src/lib/nav";
import { focusFirstSummary, pauseSummary, schedulesSummary } from "../src/lib/guardrails";
import Blocking from "../src/pages/Blocking";
import { RulesScreen } from "../src/components/guardrails/RulesScreen";
import { BlockerWarning, ThisPhoneCard } from "../src/components/guardrails/ThisPhone";
import { LimitRow } from "../src/components/limits/LimitRow";
import type { FocusFirstStatus, LimitStatus, ScheduleStatus } from "../src/lib/types";

const data = vi.hoisted(() => ({
  platform: "android",
  ff: {
    config: { enabled: true, mins: 180, weekdaysOnly: true, devices: [] },
    profileId: 1,
    profileName: "Deep work",
    targetSecs: 10800,
    productiveSecs: 600,
    blocking: true,
    appliesToday: true,
    skippedToday: false,
  },
  schedules: {
    schedules: [{ id: "s1", name: "Bedtime", start: "22:30", end: "07:00", days: Array(7).fill(true), profile: "p1", enabled: true }],
    profiles: [{ uuid: "p1", name: "Study Mode" }],
    active: null,
  },
  limits: [] as unknown[],
  profiles: [] as unknown[],
}));

vi.mock("../src/lib/api", () => ({
  api: {
    focusFirst: () => data.ff,
    schedules: () => data.schedules,
    limits: () => data.limits,
    profiles: () => data.profiles,
    settings: () => ({ overridesPerDay: 2 }),
    pauseConfig: () => ({ enabled: true, secs: 10, allowMins: 5 }),
    unlock: () => null,
    challenges: () => null,
    syncStatus: () => ({ signedIn: false }),
    syncDevices: () => [],
    phoneProtection: () => null,
  },
}));
vi.mock("../src/lib/hooks", async (original) => ({
  ...(await original<object>()),
  useLoad: (fn: () => unknown) => ({ data: fn(), error: null, reload: () => {} }),
}));
vi.mock("../src/lib/platform", () => ({ usePlatform: () => data.platform, isPhone: (p: string) => p === "android" }));

const noop = () => {};
const render = (node: ReactNode, phone = true) =>
  renderToStaticMarkup(<PageContext.Provider value={{ page: "blocking", phone }}>{node}</PageContext.Provider>);

/** Every button, input and select in `html` that isn't at least 44px tall. */
const small = (html: string) =>
  (html.match(/<(button|select|input(?![^>]*type="(checkbox|radio)"))\b[^>]*>/g) ?? []).filter((tag) => !/\b(min-)?h-11\b|min-h-\[52px\]/.test(tag));

beforeEach(() => {
  data.platform = "android";
  data.limits = [];
  data.profiles = [];
});

describe("Guardrails on a phone", () => {
  it("is one column in the designed order", () => {
    const html = render(<Blocking />);
    const at = [">Guardrails<", "Right now: Focus first", ">This week<", ">Limits<", ">Blocking profiles<", ">Rules<", ">This phone<"].map((p) => html.indexOf(p));
    expect(at).not.toContain(-1);
    expect(at).toEqual([...at].sort((a, b) => a - b));
    expect(html).not.toContain("col-span");
  });

  it("has its empty states and 44px targets", () => {
    const html = render(<Blocking />);
    expect(html).toContain("No limits yet");
    expect(html).toContain("Add limit");
    expect(html).toContain("New profile");
    expect(small(html)).toEqual([]);
  });

  it("sums up each rule, with Solve to unlock set on the computer", () => {
    const html = render(<Blocking />);
    for (const s of ["3h productive first · weekdays","Bedtime 22:30–07:00", "10 s pause, then 5 min without", "Set on your computer"]) expect(html).toContain(s);
  });

  it("shows the +15 min setting under This phone", () => {
    const html = render(<Blocking />);
    expect(html).toContain('aria-label="+15 min extensions a day"');
    expect(html).toMatch(/<option value="2" selected="">2 a day/);
    expect(html).not.toContain("+15 min extensions: 2 a day");
  });

  it("keeps the desktop page as it was", () => {
    data.platform = "windows";
    const html = render(<Blocking />, false);
    for (const s of ["+15 min extensions: 2 a day", "Your week", "Usage limits", "Automatic rules", "min-[1100px]:col-span-8"]) expect(html).toContain(s);
    expect(html).not.toContain("This phone");
  });
});

describe("Rules on a phone", () => {
  it("has a way back, every rule and only a read-only line for Solve to unlock", () => {
    const html = render(<RulesScreen onBack={noop} onFocusFirst={noop} onSchedules={noop} />);
    expect(html).toContain('aria-label="Back to Guardrails"');
    for (const s of ["Focus first", "Skip today", "Schedules", "Edit Bedtime", "Delete Bedtime", "Pause before distractions", "Set on your computer"]) expect(html).toContain(s);
    expect(html).not.toContain('aria-label="Solve to unlock"');
    expect(html).toContain("takes the stop phrase");
    expect(small(html)).toEqual([]);
  });
});

describe("app blocking on a phone", () => {
  const blocker = (over: object = {}) =>
    ({ phone: true, st: { canRepair: false, xiaomi: false }, on: true, stopped: false, repairing: false, asking: false, tried: false, open: noop, ask: noop, cancel: noop, agree: noop, repair: noop, ...over }) as never;
  const sites = { phone: true, s: { enabled: true, running: true }, asking: false, error: null, set: noop, ask: noop, cancel: noop } as never;

  it("warns once when the blocker stopped, with Fix", () => {
    const html = render(
      <>
        <BlockerWarning blocker={blocker({ stopped: true })} />
        <ThisPhoneCard blocker={blocker({ stopped: true })} sites={sites} />
      </>,
    );
    expect(html.match(/App blocking has stopped/g)).toHaveLength(1);
    expect(html).not.toContain("Apps aren");
    expect(html).toContain(">Fix<");
    expect(html).toContain("Stopped");
  });

  it("says nothing while it runs", () => {
    expect(render(<BlockerWarning blocker={blocker()} />)).toBe("");
  });

  it("offers to turn blocking on, and switches websites", () => {
    const html = render(<ThisPhoneCard blocker={blocker({ on: false })} sites={sites} />);
    expect(html).toContain("Turn on");
    expect(html).toContain('aria-label="Website blocking on this phone"');
    expect(small(html)).toEqual([]);
  });
});

describe("a limit on a phone", () => {
  const limit = { id: 1, targetType: "app", targetId: 7, name: "A very long application name that has to wrap", dailyLimitSecs: 3600, extraSecs: 0, usedSecs: 3600, othersSecs: 0, warnPct: 80, action: "block", enabled: true, members: [], daySecs: [], period: "day", reach: "all", scope: null, label: null } as unknown as LimitStatus;

  it("keeps +15 min, the switch, Edit and Delete at 44px", () => {
    const html = render(
      <ul>
        <LimitRow l={limit} onEdit={noop} onChange={noop} onError={noop} />
      </ul>,
    );
    for (const s of ["+15 min", 'role="switch"', ">Edit<", "Delete…", "Reached", "break-words"]) expect(html).toContain(s);
    expect(small(html)).toEqual([]);
  });
});

describe("rule summaries", () => {
  const ff = data.ff as unknown as FocusFirstStatus;
  const sched = data.schedules as unknown as ScheduleStatus;

  it("says off, none and nothing while loading", () => {
    expect(focusFirstSummary(null)).toBe("");
    expect(focusFirstSummary({ ...ff, config: { ...ff.config, enabled: false } })).toBe("Off");
    expect(schedulesSummary(null)).toBe("");
    expect(schedulesSummary({ ...sched, schedules: [] })).toBe("None yet");
    expect(schedulesSummary({ ...sched, schedules: [{ ...sched.schedules[0], enabled: false }] })).toBe("All off");
    expect(pauseSummary(null)).toBe("");
    expect(pauseSummary({ enabled: false, secs: 10, allowMins: 5 })).toBe("Off");
  });
});
