import { afterEach, describe, expect, it, vi } from "vitest";
import { backScreen } from "../src/lib/hooks";

/** Just enough of a browser history: entries, and popstate after back(). */
function fakeWindow() {
  const win = new EventTarget() as EventTarget & { location: { hash: string }; history: unknown; depth: () => number };
  const entries = ["#focus"];
  win.location = { get hash() { return entries[entries.length - 1]; } };
  win.history = {
    pushState: () => entries.push(win.location.hash),
    replaceState: (_: unknown, __: string, url: string) => (entries[entries.length - 1] = url),
    back: () => {
      entries.pop();
      win.dispatchEvent(new Event("popstate"));
    },
  };
  win.depth = () => entries.length;
  vi.stubGlobal("window", win);
  return win;
}

afterEach(() => vi.unstubAllGlobals());

describe("Back on a phone screen", () => {
  it("closes the screen instead of leaving the app", () => {
    const win = fakeWindow();
    const close = vi.fn<() => void>();
    const screen = backScreen(close);
    screen.listen();
    screen.show();
    expect(win.depth()).toBe(2);
    screen.back();
    expect(close).toHaveBeenCalledTimes(1);
    expect(win.depth()).toBe(1);
  });

  it("drops its entry, without closing, when left for another page", () => {
    const win = fakeWindow();
    const close = vi.fn<() => void>();
    const screen = backScreen(close);
    screen.listen();
    screen.show();
    (win.history as History).replaceState(null, "", "#dashboard");
    screen.drop();
    expect(close).not.toHaveBeenCalled();
    expect(win.depth()).toBe(1);
    expect(win.location.hash).toBe("#dashboard");
  });
});
