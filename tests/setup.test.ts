import { afterEach, describe, expect, it, vi } from "vitest";
import { markSetupShown, setupShown, shouldOpenSetup } from "../src/lib/setup";

const first = { phone: true, granted: false, shown: false, page: "dashboard" as const };

describe("shouldOpenSetup", () => {
  it("opens on a phone's first run without usage access", () => {
    expect(shouldOpenSetup(first)).toBe(true);
  });

  it("stays closed otherwise", () => {
    for (const change of [{ phone: false }, { granted: true }, { shown: true }, { page: "blocking" as const }])
      expect(shouldOpenSetup({ ...first, ...change })).toBe(false);
  });
});

describe("shown once", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("is remembered", () => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) });
    expect(setupShown()).toBe(false);
    markSetupShown();
    expect(setupShown()).toBe(true);
  });

  it("never opens by itself when storage fails", () => {
    const fail = () => {
      throw new Error("blocked");
    };
    vi.stubGlobal("localStorage", { getItem: fail, setItem: fail });
    expect(setupShown()).toBe(true);
    expect(markSetupShown).not.toThrow();
  });
});
