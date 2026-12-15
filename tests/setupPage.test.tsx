import { describe, expect, it, vi } from "vitest";
import { isValidElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { api } from "../src/lib/api";
import { PageContext, pageFrom, placeOf } from "../src/lib/nav";
import { AppBlockingRow, SiteBlockingRow } from "../src/components/phone/setupRows";
import { StayRunningCard, StaySteps } from "../src/components/phone/stayRunning";
import Setup from "../src/pages/Setup";

vi.stubGlobal("window", { location: { hash: "" } });

const render = (node: ReactNode) =>
  renderToStaticMarkup(<PageContext.Provider value={{ page: "setup", phone: true }}>{node}</PageContext.Provider>);

type Props = { children?: ReactNode; onClick?: () => void };
/** The handler of the button with this label, in what a row without state of its own returns. */
function handler(node: ReactNode, label: string): (() => void) | undefined {
  if (Array.isArray(node)) return node.map((n) => handler(n, label)).find(Boolean);
  if (!isValidElement<Props>(node)) return undefined;
  const { children, onClick } = node.props;
  return onClick && children === label ? onClick : handler(children, label);
}

const blocking = (more: object = {}) => ({
  phone: true,
  st: null,
  on: false,
  stopped: false,
  repairing: false,
  asking: false,
  tried: false,
  open: vi.fn<() => void>(),
  ask: vi.fn<() => void>(),
  cancel: vi.fn<() => void>(),
  agree: vi.fn<() => void>(),
  repair: vi.fn<() => void>(),
  setHideRecents: vi.fn<(on: boolean) => Promise<void>>(),
  ...more,
});
const sites = (more: object = {}) => ({
  phone: true,
  s: { enabled: false, running: false },
  asking: false,
  error: null,
  set: vi.fn<() => void>(),
  ask: vi.fn<() => void>(),
  cancel: vi.fn<() => void>(),
  ...more,
});

describe("Setup", () => {
  it("is a subpage of Today", () => {
    expect(pageFrom("setup")).toBe("setup");
    expect(placeOf("setup").id).toBe("today");
  });

  // Nothing has loaded here, as when every call fails.
  it("has every row, and Back and Done even with no answers", () => {
    const html = render(<Setup />);
    expect(html.match(/<h1[^>]*>([^<]*)/)?.[1]).toBe("Set up this phone");
    for (const row of ["1 · Screen time", "2 · App blocking", "3 · Website blocking", "Notifications", "Stay running", "Keep FocusTrack out of Recents", "Done"])
      expect(html).toContain(row);
    expect(html).toContain('aria-label="Back to Today"');
    expect(html).not.toContain('disabled=""');
    expect(html).not.toContain("What it sees:");
  });

  it("explains app blocking before Android's settings can open", () => {
    const b = blocking();
    handler(AppBlockingRow({ b }), "Read what it sees, then turn on")!();
    expect(b.ask).toHaveBeenCalled();
    expect(b.open).not.toHaveBeenCalled();
    expect(b.agree).not.toHaveBeenCalled();
    const asked = render(<AppBlockingRow b={blocking({ asking: true })} />);
    expect(asked).toContain("What it sees:");
    expect(asked).toContain("I agree, open settings");
  });

  it("explains the VPN before turning it on", () => {
    const v = sites();
    handler(SiteBlockingRow({ v }), "Turn on")!();
    expect(v.ask).toHaveBeenCalled();
    expect(v.set).not.toHaveBeenCalled();
    const asked = render(<SiteBlockingRow v={sites({ asking: true })} />);
    expect(asked).toContain("What it sees:");
    expect(asked).toContain("I agree, turn it on");
  });

  it("asks to lock FocusTrack in Recents only when it isn't kept out of them", () => {
    const st = { enabled: true, running: true, canRepair: false, xiaomi: true, hideRecents: true };
    const on = render(<StayRunningCard b={blocking({ st })} />);
    expect(on).toContain('aria-checked="true"');
    expect(on).toContain("Autostart");
    expect(on).toContain("No restrictions");
    expect(on).not.toContain("tap the <b>lock</b>");
    const off = render(<StayRunningCard b={blocking({ st: { ...st, hideRecents: false } })} />);
    expect(off).toContain('aria-checked="false"');
    expect(off).toContain("tap the <b>lock</b>");
  });

  it("opens Autostart and the battery screen", () => {
    const autostart = vi.spyOn(api, "openAutostart").mockResolvedValue();
    const info = vi.spyOn(api, "openAppInfo").mockResolvedValue();
    const steps = StaySteps({ hideRecents: true });
    handler(steps, "Autostart")!();
    handler(steps, "Battery")!();
    expect(autostart).toHaveBeenCalled();
    expect(info).toHaveBeenCalled();
  });

  it("shows each real state", () => {
    expect(render(<AppBlockingRow b={blocking({ on: true })} />)).toContain(">On<");
    expect(render(<AppBlockingRow b={blocking({ on: true, stopped: true })} />)).toContain(">Stopped<");
    expect(render(<SiteBlockingRow v={sites({ s: { enabled: true, running: false } })} />)).toContain(">Starting…<");
  });
});
