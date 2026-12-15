import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PageContext, openPage } from "../src/lib/nav";
import { loadCommands, matchCommands, type Command } from "../src/lib/commands";
import { useBackToClose } from "../src/lib/hooks";
import { useCommands } from "../src/components/useCommands";
import { SearchScreen } from "../src/components/PhoneSearch";
import Today from "../src/pages/Today";

const data = vi.hoisted(() => ({ platform: "android", startFocus: vi.fn<() => void>() }));

vi.mock("../src/lib/platform", () => ({ usePlatform: () => data.platform, isPhone: (p: string) => p === "android" }));
vi.mock("../src/lib/api", () => ({
  api: {
    apps: async () => [{ id: 1, name: "YouTube" }],
    websites: async () => [{ id: 2, domain: "youtube.com" }],
    limits: async () => [{ id: 3, name: "YouTube", label: null }],
    profiles: async () => [],
    startFocus: data.startFocus,
  },
}));
vi.mock("../src/lib/hooks", async (original) => ({
  ...(await original<object>()),
  useLoad: () => ({ data: null, error: null, reload: () => {} }),
}));

/** Just enough of a browser: a history stack whose Back is asynchronous. */
const stack: string[] = [];
const win = Object.assign(new EventTarget(), {
  location: {
    get hash() {
      return stack[stack.length - 1];
    },
  },
  history: {
    pushState: () => void stack.push(win.location.hash),
    replaceState: (_s: unknown, _t: string, hash: string) => void (stack[stack.length - 1] = hash),
    back: () =>
      queueMicrotask(() => {
        stack.pop();
        win.dispatchEvent(new Event("popstate"));
      }),
  },
});
// What App does when a command opens a page.
win.addEventListener("ft-navigate", (e) => win.history.replaceState(null, "", `#${(e as CustomEvent).detail}`));
vi.stubGlobal("window", win);
vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {} });

beforeEach(() => {
  stack.length = 0;
  stack.push("#dashboard");
  data.platform = "android";
});

const render = (node: ReactNode, phone = true) =>
  renderToStaticMarkup(<PageContext.Provider value={{ page: "dashboard", phone }}>{node}</PageContext.Provider>);
const settle = () => new Promise((r) => setTimeout(r));

/** The hook's result, from one server render: enough to call what it returns. */
function use<T>(hook: () => T): T {
  let out!: T;
  renderToStaticMarkup(createProbe(() => void (out = hook())));
  return out;
}
function createProbe(run: () => void) {
  const Probe = () => {
    run();
    return null;
  };
  return <Probe />;
}

const screen = (shown: Command[], over: { query?: string; error?: string } = {}) =>
  render(<SearchScreen query={over.query ?? ""} onQuery={() => {}} shown={shown} error={over.error ?? null} onPick={() => {}} onBack={() => {}} />);

describe("AC1: search on a phone", () => {
  it("has a 44 px button in Today's header, on phones only", () => {
    const button = /<button[^>]*aria-label="Jump to anything"[^>]*size-11[^>]*>/;
    expect(render(<Today />)).toMatch(button);
    data.platform = "windows";
    expect(render(<Today />, false)).not.toMatch(button);
  });

  it("is a full screen with Back, a title, a field and rows", () => {
    const html = screen([{ id: "a", label: "A very long app name", hint: "App · Insights", run: () => {} }]);
    for (const part of ['role="dialog"', 'aria-label="Back"', ">Jump to</h1>", ">Search</label>", "<input", "min-h-[52px]", "truncate", "A very long app name", "App · Insights", "lucide-chevron-right"]) {
      expect(html).toContain(part);
    }
  });
});

describe("AC2: the same commands as Ctrl K", () => {
  it("offers pages and actions at once, apps, sites and limits, all uncut", async () => {
    const all = await loadCommands(() => {});
    const empty = matchCommands(all, "", Infinity);
    expect(empty.length).toBeGreaterThan(8);
    expect(empty.map((c) => c.id)).toEqual(expect.arrayContaining(["page:dashboard", "page:settings", "start:25", "limit:3"]));
    expect(matchCommands(all, "yout", Infinity).map((c) => c.id)).toEqual(["app:1", "site:2", "limit:3"]);
  });
});

describe("AC3 and AC4: history", () => {
  it("stays on the picked page, with no entry left over", async () => {
    let closed = 0;
    const view = use(() => useBackToClose(() => closed++));
    view.show();
    openPage("applications");
    view.leave();
    await settle();
    expect(stack).toEqual(["#applications"]);
    expect(closed).toBe(1);
  });

  it("removes only its own entry on Back", async () => {
    // Closing on popstate needs a mounted view: checked in the preview.
    const view = use(() => useBackToClose(() => {}));
    view.show();
    expect(stack).toHaveLength(2);
    view.back();
    await settle();
    expect(stack).toEqual(["#dashboard"]);
  });
});

describe("AC3 and AC5: picking", () => {
  it("closes once the action has run", async () => {
    const ran = vi.fn<() => void>();
    const run = vi.fn<() => void>();
    await use(() => useCommands(ran)).pick({ id: "a", label: "A", hint: "action", run });
    expect(run).toHaveBeenCalled();
    expect(ran).toHaveBeenCalled();
  });

  it("stays open when the action fails", async () => {
    const ran = vi.fn<() => void>();
    await use(() => useCommands(ran)).pick({ id: "a", label: "A", hint: "action", run: () => Promise.reject(new Error("nope")) });
    expect(ran).not.toHaveBeenCalled();
  });

  it("shows the error, and says when nothing matches", () => {
    expect(screen([], { error: "A session is running" })).toMatch(/role="alert"[^>]*>A session is running/);
    expect(screen([], { query: "zzz" })).toContain("Nothing matches “zzz”.");
  });
});
