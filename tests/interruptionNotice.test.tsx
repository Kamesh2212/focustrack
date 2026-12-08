import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { FocusEvent } from "../src/lib/types";

vi.mock("../src/lib/api", () => ({ api: {}, isTauri: false }));

const { InterruptionView, SEEN_KEY, dismissInterruption } = await import("../src/components/InterruptionNotice");

const quit: FocusEvent = { at: "2026-12-08 21:10:00", kind: "quit", label: "Deep work" };
const noop = () => {};

afterEach(() => vi.unstubAllGlobals());

describe("interruption notice", () => {
  it("shows the title and the time it was quit or closed", () => {
    const html = renderToStaticMarkup(<InterruptionView event={quit} onShow={noop} onDismiss={noop} />);
    expect(html).toContain('role="status"');
    expect(html).toContain("Deep work was interrupted");
    expect(html).toContain("FocusTrack was quit at 21:10. It&#x27;s listed under Sessions.");
    expect(html).toContain('aria-label="Dismiss"');
    expect(html).toContain("Show sessions");
    const closed = renderToStaticMarkup(<InterruptionView event={{ ...quit, kind: "closed" }} onShow={noop} onDismiss={noop} />);
    expect(closed).toContain("FocusTrack was closed at 21:10.");
  });

  it("Dismiss remembers the event and hides the notice", () => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) });
    const hide = vi.fn<() => void>();
    dismissInterruption(quit, hide);
    expect(store.get(SEEN_KEY)).toBe(quit.at);
    expect(hide).toHaveBeenCalledOnce();
  });
});
