import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PageContext } from "../src/lib/nav";
import { PhoneAccessBanner } from "../src/components/phone/PhoneAccessBanner";
import { ProtectionBanner, turnBackOn } from "../src/components/phone/protection";
import { PhoneProtectionRow } from "../src/components/settings/PhoneRows";
import type { Protection } from "../src/lib/types";

const state = vi.hoisted(() => ({
  data: null as Protection | null,
  granted: true as boolean | null,
  calls: [] as string[],
}));

vi.mock("../src/lib/platform", () => ({ usePlatform: () => "android", isPhone: (p: string) => p === "android" }));
vi.mock("../src/lib/hooks", () => ({ useLoad: () => ({ data: state.data, error: null, loading: false, reload: () => {} }) }));
vi.mock("../src/components/phone/usageAccess", () => ({
  usePhoneAccess: () => ({ phone: true, granted: state.granted, open: () => {} }),
}));
vi.mock("../src/lib/api", () => ({
  api: {
    openPhoneBlocking: async () => void state.calls.push("accessibility"),
    openUsageAccess: async () => void state.calls.push("usage"),
    setPhoneSiteBlocking: async (on: boolean) => void state.calls.push(`sites ${on}`),
  },
}));

const html = (node: ReactNode) =>
  renderToStaticMarkup(<PageContext.Provider value={{ page: "dashboard", phone: true }}>{node}</PageContext.Provider>);

beforeEach(() => {
  state.data = { off: [], reminders: true };
  state.granted = true;
  state.calls = [];
});

describe("protection switched off", () => {
  it("says nothing while all is on, or before it's known", () => {
    expect(html(<ProtectionBanner />)).toBe("");
    state.data = null;
    expect(html(<ProtectionBanner />)).toBe("");
    expect(html(<PhoneAccessBanner />)).toBe("");
  });

  it("names everything that is off", () => {
    state.data = { off: ["apps", "usage", "sites"], reminders: true };
    for (const banner of [<ProtectionBanner key="guardrails" />, <PhoneAccessBanner key="today" />]) {
      const out = html(banner);
      expect(out).toContain("Protection is off");
      expect(out).toContain("app blocking, usage access, website blocking");
    }
  });

  it("replaces the set-up banner when usage access was switched off", () => {
    state.data = { off: ["usage"], reminders: true };
    state.granted = false;
    const out = html(<PhoneAccessBanner />);
    expect(out).toContain("Protection is off");
    expect(out).not.toContain("Set up this phone");
  });

  it("is quiet with reminders off, keeping the set-up banner", () => {
    state.data = { off: ["apps", "usage"], reminders: false };
    expect(html(<ProtectionBanner />)).toBe("");
    state.granted = false;
    expect(html(<PhoneAccessBanner />)).toContain("Set up this phone");
  });

  it("turns the first one back on where its switch is", async () => {
    await turnBackOn("apps");
    await turnBackOn("usage");
    await turnBackOn("sites");
    expect(state.calls).toEqual(["accessibility", "usage", "sites true"]);
  });

  it("has a switch for the reminders, on by default", () => {
    state.data = null;
    expect(html(<PhoneProtectionRow run={async () => {}} />)).toContain("checked");
    state.data = { off: [], reminders: false };
    expect(html(<PhoneProtectionRow run={async () => {}} />)).not.toContain('checked=""');
  });
});
