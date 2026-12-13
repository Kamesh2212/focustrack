import { describe, expect, it, vi } from "vitest";
import { isValidElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PageContext, pageFrom, placeOf } from "../src/lib/nav";
import { AppBlockingRow, SiteBlockingRow } from "../src/components/phone/setupRows";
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
    for (const row of ["1 · Screen time", "2 · App blocking", "3 · Website blocking", "Notifications", "Keep it alive", "Done"])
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

  it("shows each real state", () => {
    expect(render(<AppBlockingRow b={blocking({ on: true })} />)).toContain(">On<");
    expect(render(<AppBlockingRow b={blocking({ on: true, stopped: true })} />)).toContain(">Stopped<");
    expect(render(<SiteBlockingRow v={sites({ s: { enabled: true, running: false } })} />)).toContain(">Starting…<");
  });
});
