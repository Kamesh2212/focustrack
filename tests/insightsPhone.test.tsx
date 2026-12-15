import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { PageContext } from "../src/lib/nav";
import { deviceChips, kindTotals, labelled, twoHourly } from "../src/lib/insights";
import Insights from "../src/pages/Insights";

const full = vi.hoisted(() => {
  const days = Array.from({ length: 30 }, (_, i) => `2026-11-${String(i + 1).padStart(2, "0")}`);
  return {
    report: {
      from: days[0], to: days[29], activeSecs: 36000, idleSecs: 600, dailyAvgSecs: 1200, prevActiveSecs: 30000,
      weekdayAvgSecs: 1500, weekendAvgSecs: 900, productiveSecs: 18000, distractingSecs: 6000, peakHour: 14,
      days: days.map((day) => ({ day, activeSecs: 1200, idleSecs: 20 })),
      apps: [], sites: [], siteSecs: 0,
      categories: [{ name: "Development", color: "#000", kind: "productive", secs: 7200 }],
      productivity: days.map((day) => ({ day, productiveSecs: 600, neutralSecs: 400, distractingSecs: 200 })),
      focusSecs: 5400, focusSessions: 3, hourly: Array(24).fill(100),
      heatmap: Array.from({ length: 7 }, () => Array(24).fill(60)),
      uniqueActiveSecs: 34000, devices: [], devicesUniqueSecs: 36000, comparison: [],
    },
    insights: [{ tone: "good", text: "Focus went up." }],
    monthly: [{ month: "2026-11", activeSecs: 36000, idleSecs: 0, activeDays: 30 }],
    urges: { blocked: 0, resisted: 0, opened: 0, top: [] },
    devices: [
      { id: "pc", name: "Home PC", platform: "windows", current: false, activeSecs: 1, idleSecs: 0, lastActivity: null },
      { id: "me", name: "Pixel 8", platform: "android", current: true, activeSecs: 1, idleSecs: 0, lastActivity: null },
    ],
  };
});

const state = vi.hoisted(() => ({ data: {} as Record<string, unknown> }));

vi.mock("../src/lib/api", () => ({
  api: Object.fromEntries(["report", "insights", "monthly", "devices", "urges"].map((k) => [k, () => state.data[k]])),
}));
vi.mock("../src/lib/hooks", async (original) => ({
  ...(await original<object>()),
  useLoad: (fn: () => unknown) => ({ data: fn(), error: null, reload: () => {} }),
}));
vi.stubGlobal("window", { location: { hash: "" } });

const render = (data: object, phone = true) => {
  state.data = data as Record<string, unknown>;
  return renderToStaticMarkup(
    <PageContext.Provider value={{ page: "insights", phone }}>
      <Insights />
    </PageContext.Provider>,
  );
};

const zero = { ...full.report, activeSecs: 0, idleSecs: 0, productiveSecs: 0, focusSecs: 0, focusSessions: 0, peakHour: null, days: [], categories: [], productivity: [], hourly: Array(24).fill(0), heatmap: Array.from({ length: 7 }, () => Array(24).fill(0)) };

describe("Insights on a phone", () => {
  const html = render(full);

  it("has every section, in the designed order", () => {
    const at = [">Insights</h1>", 'aria-label="Filters"', 'aria-label="Totals"', ">How it splits<", ">Per day<", ">Categories<", ">Hours<", ">What changed<", ">Weekdays vs weekends<", ">Month by month<", ">Urges<"].map((p) => html.indexOf(p));
    expect(at).not.toContain(-1);
    expect(at).toEqual([...at].sort((a, b) => a - b));
  });

  it("keeps every number the desktop shows", () => {
    for (const part of ["Active time", "more than the period before", "Daily average", "Focused", "Sessions", "Idle", "unique active", "50% productive", "Weekdays", "25m a day", "busiest around 14:00"]) {
      expect(html).toContain(part);
    }
  });

  it("offers period and devices as one row of dropdown chips", () => {
    expect(html).toContain('aria-label="Filters"');
    expect(html.match(/aria-haspopup="menu"/g)).toHaveLength(2);
    for (const part of ['aria-label="Period"', 'aria-label="Devices"', ">7 days<", ">All devices<"]) expect(html).toContain(part);
    for (const gone of ['aria-label="Range"', 'aria-label="Device"', "<select"]) expect(html).not.toContain(gone);
  });

  it("draws 12 two-hour heatmap cells a day and thins the day labels", () => {
    expect(html).toContain("repeat(12, minmax(0, 1fr))");
    expect(html.match(/h-3\.5 rounded-\[3px\]/g)).toHaveLength(7 * 12);
    expect(html.match(/whitespace-nowrap">\d+</g)).toHaveLength(6);
  });

  it("explains every empty section", () => {
    const empty = render({ report: zero, insights: [], monthly: [], urges: full.urges, devices: [] });
    expect(empty.match(/No activity in this period\./g)).toHaveLength(4);
    for (const part of ["Nothing stands out yet.", "Choose 7 days or more", "No urges in this period."]) expect(empty).toContain(part);
    expect(empty).not.toContain('aria-label="Devices"');
    expect(empty).not.toContain(">Month by month<");
  });

  it("keeps the desktop layout", () => {
    const desktop = render(full, false);
    expect(desktop).not.toContain('aria-label="Filters"');
    for (const part of ['aria-label="Range"', "<select", "Productive, neutral, distracting", "Productive share", "Weekdays and weekends", "repeat(24, minmax(0, 1fr))"]) expect(desktop).toContain(part);
    expect(desktop).not.toContain("How it splits");
    expect(desktop).not.toContain(">Insights</h1>");
  });
});

describe("phone chart rules", () => {
  it("sums days by kind", () => {
    expect(kindTotals(full.report.productivity)).toEqual({ productive: 18000, neutral: 12000, distracting: 6000 });
    expect(kindTotals([])).toEqual({ productive: 0, neutral: 0, distracting: 0 });
  });

  it("merges hours in pairs", () => {
    expect(twoHourly(Array.from({ length: 24 }, (_, h) => h))).toEqual([1, 5, 9, 13, 17, 21, 25, 29, 33, 37, 41, 45]);
    expect(twoHourly([])).toEqual(Array(12).fill(0));
  });

  it("labels only the bars that fit", () => {
    expect([0, 1, 2, 3, 4, 5, 6].every((i) => labelled(i, 7, 7))).toBe(true);
    expect(Array.from({ length: 30 }, (_, i) => i).filter((i) => labelled(i, 30, 7))).toEqual([0, 5, 10, 15, 20, 25]);
  });

  it("names a device you are not holding by its name", () => {
    expect(deviceChips([{ ...full.devices[0], current: true }, full.devices[1]]).map((c) => c.label)).toContain("Home PC");
  });
});
