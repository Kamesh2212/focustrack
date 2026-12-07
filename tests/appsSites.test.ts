import { describe, expect, it } from "vitest";
import { daySecs, filterItems, limitFor, limitText, mergeItems } from "../src/lib/appsSites";
import { fmtDuration } from "../src/lib/format";
import type { AppSite, AppUsage, DeviceSecs, LimitStatus, SiteUsage } from "../src/lib/types";

const PC: DeviceSecs = { id: "d1", name: "Home PC", platform: "windows", secs: 0 };
const PIXEL: DeviceSecs = { id: "d3", name: "Pixel 8", platform: "android", secs: 0 };
const dev = (d: DeviceSecs, secs: number): DeviceSecs => ({ ...d, secs });

function app(id: number, name: string, exeName: string, secs: number, devices: DeviceSecs[] = []): AppUsage {
  return { id, name, exeName, categoryId: 5, category: "Entertainment", color: "#ef4444", kind: "distracting", secs, sessions: 1, members: [id], devices };
}
function site(id: number, domain: string, secs: number, devices: DeviceSecs[] = []): SiteUsage {
  return { id, domain, categoryId: 5, category: "Entertainment", color: "#ef4444", kind: "distracting", secs, sessions: 1, devices };
}
function limit(over: Partial<LimitStatus>): LimitStatus {
  return {
    id: 1, targetType: "website", targetId: 1, name: "x", key: "youtube.com", color: "#000", dailyLimitSecs: 3600, warnPct: 80, action: "block",
    enabled: true, usedSecs: 1800, extraSecs: 0, overridesUsed: 0, path: "", scope: null, reach: "device", othersSecs: 0, label: null, members: [],
    baseLimitSecs: 3600, daySecs: [], period: "day", ...over,
  };
}

const PAIRS: AppSite[] = [{ package: "com.google.android.youtube", domain: "youtube.com" }];
const YT_APP = app(1, "YouTube", "com.google.android.youtube", 600, [dev(PIXEL, 600)]);
const YT_SITE = site(1, "youtube.com", 3000, [dev(PC, 3000)]);

describe("mergeItems", () => {
  it("folds the phone app into its website", () => {
    const items = mergeItems([YT_APP, app(2, "Steam", "steam.exe", 100)], [YT_SITE], PAIRS);
    expect(items.map((i) => i.name)).toEqual(["youtube.com", "Steam"]);
    const yt = items[0];
    expect(yt.kind).toBe("website");
    expect(yt.secs).toBe(3600);
    expect(yt.devices.map((d) => [d.id, d.secs])).toEqual([["d1", 3000], ["d3", 600]]);
    expect(yt.sub).toBe("website + YouTube app on Pixel 8");
    expect(yt.mergedApps).toEqual(["YouTube"]);
  });

  it("keeps an unmapped Android app", () => {
    const items = mergeItems([app(3, "Maps", "com.google.android.apps.maps", 50)], [YT_SITE], PAIRS);
    expect(items.map((i) => i.name)).toEqual(["youtube.com", "Maps"]);
  });

  it("keeps a mapped app that has no website row", () => {
    const items = mergeItems([YT_APP], [], PAIRS);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ kind: "app", name: "YouTube", sub: "com.google.android.youtube" });
  });

  it("keys apps by lower-case exe and sites by domain", () => {
    const [a, s] = mergeItems([app(2, "Word", "WINWORD.EXE", 10)], [site(9, "reddit.com", 5)], []);
    expect(a.key).toBe("winword.exe");
    expect(s.key).toBe("reddit.com");
  });
});

describe("filterItems", () => {
  const items = mergeItems([app(2, "Steam", "steam.exe", 100), app(4, "Idle", "idle.exe", 0)], [YT_SITE], PAIRS);
  it("filters by show", () => {
    expect(filterItems(items, "app", "").map((i) => i.name)).toEqual(["Steam"]);
    expect(filterItems(items, "website", "").map((i) => i.name)).toEqual(["youtube.com"]);
    expect(filterItems(items, "all", "")).toHaveLength(2);
  });
  it("searches name, exe, domain and category, ignoring case", () => {
    expect(filterItems(items, "all", "STEAM").map((i) => i.name)).toEqual(["Steam"]);
    expect(filterItems(items, "all", "steam.exe")).toHaveLength(1);
    expect(filterItems(items, "all", "YouTube.com")).toHaveLength(1);
    expect(filterItems(items, "all", "entertain")).toHaveLength(3);
    expect(filterItems(items, "all", "nope")).toEqual([]);
  });
  it("hides rows with no time unless searched for", () => {
    expect(filterItems(items, "all", "").map((i) => i.name)).not.toContain("Idle");
    expect(filterItems(items, "all", "idle").map((i) => i.name)).toEqual(["Idle"]);
  });
});

describe("limitFor", () => {
  const [yt] = mergeItems([], [YT_SITE], PAIRS);
  it("matches by key", () => {
    const l = limit({});
    expect(limitFor(yt, [limit({ id: 9, key: "other.com" }), l])).toBe(l);
  });
  it("matches a group member", () => {
    const g = limit({ id: 2, key: "instagram.com", members: [{ kind: "website", key: "YouTube.com" }] });
    expect(limitFor(yt, [g])).toBe(g);
  });
  it("is null with none", () => {
    expect(limitFor(yt, [limit({ key: "other.com" })])).toBeNull();
  });
  it("does not mix an app and a website with the same key", () => {
    expect(limitFor(yt, [limit({ targetType: "app" })])).toBeNull();
  });
});

describe("limitText", () => {
  const f = fmtDuration;
  it("words each action and period", () => {
    expect(limitText(limit({ action: "notify" }), f)).toBe("Daily limit: 30m of 1h · notifies");
    expect(limitText(limit({ action: "block" }), f)).toBe("Daily limit: 30m of 1h · blocks");
    expect(limitText(limit({ action: "warn_then_block", period: "week", usedSecs: 12600, dailyLimitSecs: 18000 }), f)).toBe(
      "Weekly limit: 3h 30m of 5h · warns, then blocks",
    );
  });
});

describe("daySecs", () => {
  const [yt] = mergeItems([YT_APP], [YT_SITE], PAIRS);
  it("adds the site and its folded app", () => {
    expect(daySecs(yt, [app(1, "YouTube", "com.google.android.youtube", 120)], [site(1, "youtube.com", 300)])).toBe(420);
  });
  it("is zero when the day has neither", () => {
    expect(daySecs(yt, [], [])).toBe(0);
  });
  it("sums an app across its platforms", () => {
    const [steam] = mergeItems([{ ...app(2, "Steam", "steam.exe", 5), members: [2, 7] }], [], []);
    expect(daySecs(steam, [{ ...app(2, "Steam", "steam.exe", 40), members: [2, 7] }], [])).toBe(40);
  });
});
