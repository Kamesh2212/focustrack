import { describe, expect, it } from "vitest";
import { dayPlanText, draftFrom, emptyDraft, memberFromText, memberLabel, splitByPlace } from "../src/components/limits/limit";
import type { LimitStatus } from "../src/lib/types";

describe("memberFromText", () => {
  it("reads exes, Android packages and websites", () => {
    expect(memberFromText(" Discord.exe ")).toEqual({ kind: "app", key: "discord.exe" });
    expect(memberFromText("com.instagram.android")).toEqual({ kind: "app", key: "com.instagram.android" });
    expect(memberFromText("https://www.tiktok.com/foryou")).toEqual({ kind: "website", key: "tiktok.com" });
  });

  it("refuses what is neither", () => {
    expect(memberFromText("")).toBeNull();
    expect(memberFromText("not a site")).toBeNull();
    expect(memberFromText("discord")).toBeNull();
  });

  it("labels apps without .exe", () => {
    expect(memberLabel({ kind: "app", key: "discord.exe" })).toBe("discord");
    expect(memberLabel({ kind: "website", key: "tiktok.com" })).toBe("tiktok.com");
  });
});

const limit = (over: Partial<LimitStatus>): LimitStatus =>
  ({
    targetType: "website",
    targetId: 7,
    dailyLimitSecs: 5400,
    baseLimitSecs: 5400,
    warnPct: 80,
    action: "block",
    enabled: true,
    reach: "device",
    label: null,
    members: [],
    period: "day",
    daySecs: [null, null, null, null, null, 0, 7200],
    ...over,
  }) as LimitStatus;

describe("draftFrom", () => {
  it("splits the usual limit into hours and minutes and weekdays into minutes", () => {
    const d = draftFrom(limit({}));
    expect([d.hours, d.minutes]).toEqual([1, 30]);
    expect(d.dayMins).toEqual([null, null, null, null, null, 0, 120]);
    expect(d.label).toBe("");
  });

  it("gives limits without weekday plans a blank one", () => {
    expect(draftFrom(limit({ daySecs: [] })).dayMins).toEqual(emptyDraft().dayMins);
  });
});

describe("dayPlanText", () => {
  it("names only the days with their own limit", () => {
    const sat = new Date(2024, 0, 6).toLocaleDateString(undefined, { weekday: "short" });
    const sun = new Date(2024, 0, 7).toLocaleDateString(undefined, { weekday: "short" });
    expect(dayPlanText(limit({}))).toBe(`${sat} none · ${sun} 2h`);
  });
});

describe("splitByPlace", () => {
  const known = [
    { id: 1, exe: "com.miui.calculator" },
    { id: 2, exe: "explorer.exe" },
  ];
  const phone = new Set(["com.miui.calculator"]);
  const ids = (l: { id: number }[]) => l.map((o) => o.id);

  it("leaves a computer's apps out of a limit for this phone", () => {
    const r = splitByPlace(known, phone, "device", "");
    expect([ids(r.here), ids(r.elsewhere), r.hidden]).toEqual([[1], [], true]);
  });

  it("offers them apart when the limit counts all devices, or one is picked", () => {
    expect(ids(splitByPlace(known, phone, "all", "").elsewhere)).toEqual([2]);
    expect(ids(splitByPlace(known, phone, "device", "id:2").elsewhere)).toEqual([2]);
  });

  it("keeps everything until the installed apps are known", () => {
    expect(ids(splitByPlace(known, new Set(), "device", "").here)).toEqual([1, 2]);
  });
});
