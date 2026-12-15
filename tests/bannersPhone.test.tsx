import { describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PageContext, openGuardrailRules, takeRulesRequest } from "../src/lib/nav";

vi.stubGlobal("window", { location: { hash: "", search: "" }, dispatchEvent: () => true });
vi.stubGlobal("CustomEvent", class {});

const { Banner, ErrorNote } = await import("../src/components/ui");
const { UpdateBannerView } = await import("../src/components/Updates");
const { InterruptionView } = await import("../src/components/InterruptionNotice");
const { PhoneEndConfirm } = await import("../src/components/session/EndControls");

const render = (node: ReactNode, phone = true) =>
  renderToStaticMarkup(<PageContext.Provider value={{ page: "dashboard", phone }}>{node}</PageContext.Provider>);

const noop = () => {};
const update = { current: "2.0.0", version: "2.1.0", notes: null, downloadUrl: "https://example.com/app.apk" };
const event = { at: "2026-12-04 21:10:00", kind: "closed", label: "Deep work" };
const buttons = (html: string) => html.match(/<button[^>]*>/g) ?? [];
const touchSized = (html: string) => buttons(html).every((b) => /\b(h-11|min-h-11)\b/.test(b));

const banner = (
  <Banner icon={() => null} onClick={noop}>
    <span>Text</span>
  </Banner>
);

describe("banners on a phone", () => {
  it("are finger-sized and wrap long words", () => {
    const html = render(banner);
    expect(touchSized(html)).toBe(true);
    expect(html).toContain("[overflow-wrap:anywhere]");
    expect(render(<ErrorNote error="x" />)).toContain("break-words");
  });

  it("can put off or download an update", () => {
    const html = render(<UpdateBannerView update={update} busy={false} error={null} onLater={noop} onInstall={noop} onBrowser={noop} />);
    expect(html).toContain('role="status"');
    expect(html).toContain("Later");
    expect(html).toContain(">Update<");
    expect(buttons(html)).toHaveLength(2);
    expect(touchSized(html)).toBe(true);
  });

  it("can dismiss or follow up an interruption", () => {
    const html = render(<InterruptionView event={event} onShow={noop} onDismiss={noop} />);
    expect(html).toContain("Deep work was interrupted");
    expect(html).toContain("Dismiss");
    expect(html).toContain("Show sessions");
    expect(touchSized(html)).toBe(true);
  });
});

describe("banners on a computer", () => {
  it("keep their size and wording", () => {
    expect(render(banner, false)).not.toMatch(/min-h-11|overflow-wrap/);
    const up = render(<UpdateBannerView update={update} busy={false} error={null} onLater={noop} onInstall={noop} onBrowser={noop} />, false);
    expect(up).toContain("h-8");
    expect(up).toContain(">Update<");
    const cut = render(<InterruptionView event={event} onShow={noop} onDismiss={noop} />, false);
    expect(cut).toContain('aria-label="Dismiss"');
    expect(cut).toContain("size-8");
  });
});

describe("ending early on a phone", () => {
  const sheet = (waitSecs: number, ready: boolean) =>
    render(
      <PhoneEndConfirm name="Deep work" left={31 * 60} waitSecs={waitSecs} stopPhrase="I want to stop" phrase="" ready={ready} error={null} onPhrase={noop} onKeep={noop} onEnd={noop} />,
    );

  it("is a dialog that still needs the phrase", () => {
    const html = sheet(0, false);
    expect(html).toContain('role="dialog"');
    expect(html).toContain("End Deep work early?");
    expect(html).toContain("I want to stop");
    expect(html).toContain("<input");
    expect(html).toMatch(/disabled=""[^>]*>End session/);
    expect(sheet(0, true)).not.toContain('disabled=""');
  });

  it("only lets you keep focusing during the strict wait", () => {
    const html = sheet(42, false);
    expect(html).toContain("42s");
    expect(html).toContain("Keep focusing");
    expect(html).not.toContain("<input");
    expect(html).not.toContain("End session");
  });
});

describe("a banner asking for Rules", () => {
  it("is taken once", () => {
    openGuardrailRules();
    expect(takeRulesRequest()).toBe(true);
    expect(takeRulesRequest()).toBe(false);
  });
});
