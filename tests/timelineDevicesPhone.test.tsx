import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactElement } from "react";
import { PageContext, type PageId } from "../src/lib/nav";
import { sharePct } from "../src/lib/devices";
import History from "../src/pages/History";
import Devices from "../src/pages/Devices";
import { LinkedDeviceRow } from "../src/components/devices/LinkedDeviceRow";
import type { SessionRow, SyncDevice } from "../src/lib/types";

const state = vi.hoisted(() => ({ data: {} as Record<string, unknown> }));

vi.mock("../src/lib/api", () => ({
  api: Object.fromEntries(["history", "report", "syncStatus", "syncDevices"].map((k) => [k, () => state.data[k]])),
}));
vi.mock("../src/lib/hooks", async (original) => ({
  ...(await original<object>()),
  useLoad: (fn: () => unknown) => ({ data: fn(), error: null, reload: () => {}, loading: false }),
}));
vi.stubGlobal("window", { location: { hash: "" } });

const render = (el: ReactElement, data: object = {}, phone = true, page: PageId = "history") => {
  state.data = data as Record<string, unknown>;
  return renderToStaticMarkup(<PageContext.Provider value={{ page, phone }}>{el}</PageContext.Provider>);
};

const LONG = "a-very-long-website-name-that-never-ends.example.com";
const session: SessionRow = {
  id: 1, appName: LONG, exeName: "chrome", category: "Video", color: "#000",
  day: "2026-12-13", start: "2026-12-13 18:02:00", end: "2026-12-13 18:20:00", secs: 1080,
};

const stats = (id: string, name: string, platform: string, activeSecs: number) => ({
  id, name, platform, current: id === "me", activeSecs, idleSecs: 0, dailyAvgSecs: 60, weekendAvgSecs: 0,
  productiveSecs: 0, distractingSecs: 0, topCategory: null, topApp: null, lastActivity: null,
});
const two = [stats("me", "Pixel 8", "android", 3600), stats("pc", "Home PC", "windows", 10800)];
const devicesData = (list: ReturnType<typeof stats>[]) => ({
  report: { devices: list, devicesUniqueSecs: 12000, comparison: list },
  syncStatus: { signedIn: false, state: "signed_out" },
});

const linked = (over: Partial<SyncDevice> = {}): SyncDevice => ({
  id: "pc", name: "Home PC", platform: "windows", appVersion: "2.0.0", lastSeen: null, online: false, lastActivity: null,
  paused: true, syncError: null, syncDisabled: true, current: false, ...over,
});

describe("Timeline on a phone", () => {
  it("has one row of chips, an icon export, the category inside the name field, lanes and wrapping rows", () => {
    const html = render(<History />, { history: [session] });
    for (const part of ['aria-label="Export CSV"', 'aria-label="Filters"', 'aria-label="Period"', 'aria-label="Show"', ">7 days<", ">Apps<", 'aria-label="Filter by name"', 'aria-label="Category"', ">Days</h2>", "min-h-11", "18:02–18:20 · Video"]) {
      expect(html).toContain(part);
    }
    expect(html.match(/aria-haspopup="menu"/g)).toHaveLength(2);
    expect(html).not.toContain(">Export CSV<");
    for (const gone of ['aria-label="Range"', 'aria-label="Show" class="flex gap-1']) expect(html).not.toContain(gone);
    const field = html.slice(html.indexOf('aria-label="Filter by name"'));
    expect(field.indexOf('aria-label="Category"')).toBeGreaterThan(0);
    expect(field.indexOf('aria-label="Category"')).toBeLessThan(field.indexOf("</label>"));
    expect(html.indexOf('aria-label="Filters"')).toBeLessThan(html.indexOf('aria-label="Filter by name"'));
    expect(html).toMatch(/<p class="break-words text-sm">a-very-long/);
  });

  it("says so when nothing matches", () => {
    const html = render(<History />, { history: [] });
    expect(html).toContain("No sessions match these filters.");
    expect(html).toContain("Export CSV");
  });

  it("is unchanged on desktop", () => {
    const html = render(<History />, { history: [session] }, false);
    expect(html).toContain("h-9 min-w-[180px] flex-1");
    expect(html).toContain("h-8 whitespace-nowrap rounded-full");
    for (const part of ['aria-label="Range"', "Export CSV</button>", 'aria-label="Show"']) expect(html).toContain(part);
    expect(html).not.toContain('aria-label="Filters"');
    expect(html).toContain(">Week at a glance</h2>");
    expect(html).not.toContain("min-h-11");
  });
});

describe("Devices on a phone", () => {
  const page = (list: ReturnType<typeof stats>[], phone = true) => render(<Devices />, devicesData(list), phone, "devices");

  it("shows both totals side by side and each device's share", () => {
    const html = page(two);
    for (const part of [">Devices</h1>", "grid grid-cols-2", ">Combined<", ">Unique<", "25%", "75%", "Pixel 8 share of combined time", "Sync is off"]) {
      expect(html).toContain(part);
    }
  });

  it("has the period chip only, with the same three ranges as before", () => {
    const html = page(two);
    expect(html.match(/aria-haspopup="menu"/g)).toHaveLength(1);
    expect(html).toContain('aria-label="Period"');
    expect(html).not.toContain('aria-label="Range"');
    expect(page(two, false)).toContain('aria-label="Range"');
    expect(page(two, false)).not.toContain('aria-label="Filters"');
  });

  it("copes with one device and no activity", () => {
    const html = page([stats("me", "Pixel 8", "android", 0)]);
    expect(html).toContain("No activity");
    expect(html).not.toContain("Share");
  });

  it("is unchanged on desktop", () => {
    const html = page(two, false);
    expect(html).toContain(">Your devices</h1>");
    expect(html).toContain("border-t border-line pt-3.5");
    expect(html).not.toContain("Share");
    expect(html).not.toContain("grid grid-cols-2");
  });

  it("works out a share of nothing as zero", () => {
    expect(sharePct(30, 120)).toBe(25);
    expect(sharePct(0, 0)).toBe(0);
  });
});

describe("a linked device", () => {
  const row = (d: SyncDevice, phone = true) => render(<LinkedDeviceRow d={d} act={() => {}} />, {}, phone, "devices");

  it("keeps another device's actions behind a 44px Manage button on phones", () => {
    const html = row(linked());
    expect(html).toMatch(/aria-label="Manage Home PC" aria-expanded="false" class="flex h-11 w-11/);
    expect(html).toContain("Tracking paused");
    expect(html).toContain("Sync off");
    expect(html).not.toContain("Delete its history");
  });

  it("offers Rename at 44px for this phone", () => {
    const html = row(linked({ id: "me", current: true, paused: false, syncDisabled: false }));
    expect(html).toContain("h-11");
    expect(html).toContain("Rename");
    expect(html).not.toContain("Manage");
  });

  it("lists every action on desktop", () => {
    const html = row(linked({ syncDisabled: false }), false);
    for (const part of ["Resume tracking", "Turn sync off", "Delete its history", "Remove"]) expect(html).toContain(part);
    expect(html).not.toContain("Manage");
  });
});
