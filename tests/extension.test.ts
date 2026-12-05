import { beforeAll, describe, expect, it } from "vitest";

type State = { blocked: string[]; focusBlocked: string[]; focusAllowOnly: string[] | null };
type Rules = {
  domainOf: (url: string) => string | null;
  matches: (domain: string | null, list: string[]) => boolean;
  blockReason: (domain: string | null, state: State) => "limit" | "focus" | null;
};
let rules: Rules;

beforeAll(async () => {
  // A plain script, as the browser loads it: it sets globalThis.FocusTrackRules.
  // @ts-expect-error no types for the extension's scripts
  await import("../extension/rules.js");
  rules = (globalThis as unknown as { FocusTrackRules: Rules }).FocusTrackRules;
});

const none: State = { blocked: [], focusBlocked: [], focusAllowOnly: null };

describe("extension: which site a tab is on", () => {
  it("keeps only the site, without www", () => {
    expect(rules.domainOf("https://www.YouTube.com/watch?v=1")).toBe("youtube.com");
    expect(rules.domainOf("http://m.example.org/a")).toBe("m.example.org");
  });

  it("ignores pages that aren't websites", () => {
    expect(rules.domainOf("chrome://extensions")).toBeNull();
    expect(rules.domainOf("file:///C:/x.html")).toBeNull();
    expect(rules.domainOf("not a url")).toBeNull();
  });

  it("matches a site and its subdomains, not look-alikes", () => {
    expect(rules.matches("youtube.com", ["youtube.com"])).toBe(true);
    expect(rules.matches("m.youtube.com", ["youtube.com"])).toBe(true);
    expect(rules.matches("notyoutube.com", ["youtube.com"])).toBe(false);
    expect(rules.matches(null, ["youtube.com"])).toBe(false);
  });
});

describe("extension: why a site is blocked", () => {
  it("is open when nothing blocks it", () => {
    expect(rules.blockReason("youtube.com", none)).toBeNull();
  });

  it("puts a used-up limit before focus", () => {
    const state = { ...none, blocked: ["youtube.com"], focusBlocked: ["youtube.com"] };
    expect(rules.blockReason("youtube.com", state)).toBe("limit");
  });

  it("blocks for focus by list, or anything outside an allow-only list", () => {
    expect(rules.blockReason("reddit.com", { ...none, focusBlocked: ["reddit.com"] })).toBe("focus");
    const allowOnly = { ...none, focusAllowOnly: ["leetcode.com"] };
    expect(rules.blockReason("youtube.com", allowOnly)).toBe("focus");
    expect(rules.blockReason("leetcode.com", allowOnly)).toBeNull();
    // Browser pages have no site, so an allow-only list leaves them alone.
    expect(rules.blockReason(null, allowOnly)).toBeNull();
  });
});
