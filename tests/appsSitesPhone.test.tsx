import { describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PageContext } from "../src/lib/nav";
import { mergeItems, partText, whereText } from "../src/lib/appsSites";
import type { AppUsage, LimitStatus, SiteUsage } from "../src/lib/types";
import AppsSites from "../src/pages/AppsSites";
import { DetailsPanel } from "../src/components/apps/DetailsPanel";

const phoneDev = { id: "d3", name: "Pixel 8", platform: "android", secs: 600 };
const pc = { id: "d1", name: "Home PC", platform: "windows", secs: 900 };
const app = (name: string, exeName: string, devices = [phoneDev]): AppUsage => ({
  id: name.length, name, exeName, categoryId: 1, category: "Video", color: "#f00", kind: "distracting",
  secs: 600, sessions: 1, members: [name.length], devices,
});
const site: SiteUsage = { id: 1, domain: "youtube.com", categoryId: 1, category: "Video", color: "#f00", kind: "distracting", secs: 900, sessions: 1, devices: [pc] };
const devices = [
  { id: "d1", name: "Home PC", current: false },
  { id: "d3", name: "Pixel 8", current: true },
];

const data = vi.hoisted(() => ({ apps: [] as unknown[], sites: [] as unknown[] }));
vi.mock("../src/lib/api", () => ({
  api: {
    devices: () => [],
    apps: () => data.apps,
    websites: () => data.sites,
    categories: () => [{ id: 1, name: "Video" }],
    limits: () => [],
    appSites: () => [],
    browserStatus: () => null,
  },
}));
vi.mock("../src/lib/hooks", async (original) => ({
  ...(await original<object>()),
  useLoad: (fn: () => unknown) => {
    const value = fn();
    return { data: value instanceof Promise ? null : value, error: null, loading: false, reload: () => {} };
  },
}));
vi.mock("../src/components/ExtensionStatus", () => ({ useBrowserStatus: () => ({ data: null }), browserLabel: (b: string) => b }));
vi.mock("../src/components/Pairing", () => ({ UnpairedNotice: () => null }));
vi.stubGlobal("window", { location: { hash: "" } });
vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {} });

const render = (node: ReactNode, phone = true) =>
  renderToStaticMarkup(<PageContext.Provider value={{ page: "applications", phone }}>{node}</PageContext.Provider>);

describe("Apps & sites on a phone", () => {
  it("lists full-row buttons with where the time was spent, and opens no sheet by itself", () => {
    data.apps = [app("A very long application name that goes on", "com.example.app")];
    data.sites = [site];
    const html = render(<AppsSites />);
    for (const part of ['aria-label="Search"', "min-h-[52px]", "truncate text-sm", "Sites from your computers", "2 items"]) {
      expect(html).toContain(part);
    }
    expect(html).not.toContain('role="dialog"');
    expect(html).not.toContain("<select");
  });

  it("filters with one row of chips above the search field", () => {
    const html = render(<AppsSites />);
    expect(html.match(/aria-haspopup="menu"/g)).toHaveLength(2);
    for (const part of ['aria-label="Period"', ">Today<", 'aria-label="Show"', ">All<"]) expect(html).toContain(part);
    expect(html).not.toContain('aria-label="Range"');
    expect(html).not.toContain('aria-pressed');
    expect(html.indexOf('aria-label="Filters"')).toBeLessThan(html.indexOf('aria-label="Search"'));
    const desktop = render(<AppsSites />, false);
    for (const part of ['aria-label="Range"', 'aria-label="Show"', "Everything"]) expect(desktop).toContain(part);
    expect(desktop).not.toContain('aria-label="Filters"');
  });

  it("says so when there is nothing", () => {
    data.apps = [];
    data.sites = [];
    expect(render(<AppsSites />)).toContain("No app or website usage in this period.");
  });

  it("keeps list and details side by side on desktop", () => {
    data.apps = [app("YouTube", "com.google.android.youtube")];
    data.sites = [];
    const html = render(<AppsSites />, false);
    for (const part of [">Everything</button>", ">Websites</button>", 'aria-label="YouTube details"', "<select"]) {
      expect(html).toContain(part);
    }
    expect(html).not.toContain('role="dialog"');
  });
});

describe("details in the sheet", () => {
  const item = mergeItems([app("YouTube", "com.google.android.youtube")], [site], [{ package: "com.google.android.youtube", domain: "youtube.com" }])[0];
  const week = { days: ["2026-12-07", "2026-12-08"], secs: [60, 120] };
  const sheet = (limit: LimitStatus | null) =>
    render(
      <DetailsPanel
        item={item}
        categories={[{ id: 1, name: "Video" } as never]}
        week={week}
        limit={limit}
        order={devices}
        several
        onChanged={() => {}}
        onEditLimit={() => {}}
        onAddLimit={() => {}}
      />,
    );

  it("shows chart, per-device split, category and limit with 44px controls", () => {
    const html = sheet(null);
    const at = ["Last 7 days", "Home PC", "This phone", "Category", "No limit on this yet.", "Add a limit", "Add to a profile"].map((p) => html.indexOf(p));
    expect(at).not.toContain(-1);
    expect(at).toEqual([...at].sort((a, b) => a - b));
    expect(html).toContain("YouTube app");
    expect(html).toMatch(/<select[^>]*h-11/);
    expect(html).not.toContain("h-9");
  });

  it("renames apps with a 48px field", () => {
    const only = mergeItems([app("Maps", "com.maps")], [], [])[0];
    const html = render(<DetailsPanel item={only} categories={null} week={null} limit={null} order={devices} several={false} onChanged={() => {}} onEditLimit={() => {}} onAddLimit={() => {}} />);
    expect(html).toMatch(/<input[^>]*h-12/);
    expect(html).toContain("Rename");
  });
});

describe("phone row text", () => {
  it("names the devices, calling the current one this phone", () => {
    const [both] = mergeItems([app("Chrome", "com.chrome", [phoneDev, pc])], [], []);
    expect(whereText(both, devices)).toBe("This phone, Home PC");
  });

  it("uses the only device when rows have no split, else the package", () => {
    const [alone] = mergeItems([app("Maps", "com.maps", [])], [], []);
    expect(whereText(alone, [devices[1]])).toBe("This phone");
    expect(whereText(alone, [])).toBe("com.maps");
  });

  it("says which part of a merged website came from where", () => {
    const [item] = mergeItems([app("YouTube", "yt")], [site], [{ package: "yt", domain: "youtube.com" }]);
    expect(whereText(item, devices)).toBe("website + YouTube app on Pixel 8");
    expect(partText(item, "android")).toBe("YouTube app");
    expect(partText(item, "windows")).toBe("youtube.com");
  });
});
