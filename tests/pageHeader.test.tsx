import { describe, expect, it, vi } from "vitest";
import { createElement, type FunctionComponent } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PageContext, PHONE_INSETS, PLACES, placeOf, type PageId } from "../src/lib/nav";
import { BottomNav } from "../src/components/Rail";
import Today from "../src/pages/Today";
import Study from "../src/pages/Study";
import Notes from "../src/pages/Notes";
import Focus from "../src/pages/Focus";
import Insights from "../src/pages/Insights";
import AppsSites from "../src/pages/AppsSites";
import History from "../src/pages/History";
import Devices from "../src/pages/Devices";
import Blocking from "../src/pages/Blocking";
import Progress from "../src/pages/Progress";
import Settings from "../src/pages/Settings";
import NewSession from "../src/pages/NewSession";

vi.stubGlobal("__APP_VERSION__", "0.0.0");
vi.stubGlobal("window", { location: { hash: "" } });
vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {} });

const PAGES: [PageId, FunctionComponent<any>][] = [
  ["dashboard", Today],
  ["study", Study],
  ["notes", Notes],
  ["focus", Focus],
  ["overview", Insights],
  ["applications", AppsSites],
  ["history", History],
  ["devices", Devices],
  ["blocking", Blocking],
  ["progress", Progress],
  ["settings", Settings],
  ["session", NewSession],
];

const render = (page: PageId, Page: FunctionComponent<any>, phone: boolean) =>
  renderToStaticMarkup(
    <PageContext.Provider value={{ page, phone }}>{createElement(Page, { onThemeChange: () => {} })}</PageContext.Provider>,
  );
const count = (html: string, pattern: RegExp) => html.match(pattern)?.length ?? 0;
const tabs = (page: PageId) => new RegExp(`<nav aria-label="${placeOf(page).label} pages"`, "g");

describe("page headers", () => {
  it("covers every tab", () => {
    const ids = PLACES.flatMap((p) => p.tabs.map((t) => t.id));
    expect(PAGES.map(([id]) => id)).toEqual(expect.arrayContaining(ids));
  });

  it.each(PAGES)("phone: %s has one title, and its place's tabs under it", (page, Page) => {
    const html = render(page, Page, true);
    expect(count(html, /<h1/g)).toBe(1);
    const hasTabs = page !== "session" && placeOf(page).tabs.length > 1;
    expect(count(html, tabs(page))).toBe(hasTabs ? 1 : 0);
    if (!hasTabs) return;
    expect(html.indexOf("<h1")).toBeLessThan(html.search(tabs(page)));
    const current = html.match(/<button[^>]*aria-current="page"[^>]*>([^<]*)</);
    expect(current?.[1]).toBe(placeOf(page).tabs.find((t) => t.id === page)!.label.replace("&", "&amp;"));
    expect(current?.[0]).toContain("h-11");
  });

  // Desktop keeps its tabs in App, and pages that had no title stay without one.
  it.each(PAGES)("desktop: %s has no tabs in its header", (page, Page) => {
    const html = render(page, Page, false);
    expect(count(html, / pages"/g)).toBe(0);
    expect(count(html, /<h1/g)).toBe(["notes", "applications", "history"].includes(page) ? 0 : 1);
    expect(html).not.toContain("text-2xl font-semibold tracking-tight");
  });
});

describe("phone insets", () => {
  // Turned sideways, the navigation bar is beside the app and covered the rail.
  it("keeps clear of the sides as well as the status bar", () => {
    for (const side of ["top", "left", "right"]) expect(PHONE_INSETS).toContain(`env(safe-area-inset-${side})`);
  });
});

describe("BottomNav", () => {
  const nav = (phone: boolean) => renderToStaticMarkup(<BottomNav current="today" onPick={() => {}} phone={phone} />);

  it("keeps the bottom inset, with the phone's look only on phones", () => {
    for (const html of [nav(true), nav(false)]) {
      expect(html).toContain("pb-[var(--ft-inset-bottom,env(safe-area-inset-bottom))]");
      expect(count(html, /<button/g)).toBe(PLACES.length);
      expect(count(html, /aria-current="page"/g)).toBe(1);
    }
    expect(nav(true)).toContain("h-[72px]");
    expect(nav(false)).not.toContain("h-[72px]");
  });
});
