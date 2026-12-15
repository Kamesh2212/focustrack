import { api } from "./api";
import { addDays, today } from "./format";
import { PLACES, openPage } from "./nav";
import { LENGTHS, quickPlan, usualProfile } from "./session";

/** One entry in the Ctrl K palette (#111): a page, an app or site, or an action. */
export interface Command {
  id: string;
  label: string;
  /** Where it leads, or "action": shown on the right. */
  hint: string;
  /** Only listed once something is typed (apps and sites: there are many). */
  searchOnly?: boolean;
  run: () => void | Promise<void>;
}

/**
 * The commands that match what was typed, best first: every word must appear
 * in the label or hint; labels that start with the text come first, then
 * labels that contain it, then the rest, each in their original order.
 */
export function matchCommands(all: Command[], query: string, max = 8): Command[] {
  const q = query.trim().toLowerCase();
  if (!q) return all.filter((c) => !c.searchOnly).slice(0, max);
  const words = q.split(/\s+/);
  const rank = (c: Command) => {
    const label = c.label.toLowerCase();
    return label.startsWith(q) ? 0 : label.includes(q) ? 1 : 2;
  };
  return all
    .filter((c) => {
      const text = `${c.label} ${c.hint}`.toLowerCase();
      return words.every((w) => text.includes(w));
    })
    .map((c, i) => ({ c, i, r: rank(c) }))
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .slice(0, max)
    .map((x) => x.c);
}

const PALETTE_EVENT = "ft-palette";

/** Opens the Ctrl K palette, for a button that does what the shortcut does. */
export function openPalette() {
  window.dispatchEvent(new Event(PALETTE_EVENT));
}

/** Calls `open` whenever something asks for the palette. */
export function onPaletteRequest(open: () => void): () => void {
  window.addEventListener(PALETTE_EVENT, open);
  return () => window.removeEventListener(PALETTE_EVENT, open);
}

export const PAGES: Command[] = PLACES.flatMap((place) =>
  place.tabs.map((t) => ({
    id: `page:${t.id}`,
    label: t.label,
    hint: t.label === place.label ? place.label : `${place.label} page`,
    run: () => openPage(t.id),
  })),
);

/** Everything the palette offers: pages and actions now, apps, sites and limits once loaded. */
export async function loadCommands(startMusic: () => void): Promise<Command[]> {
  const from = addDays(today(), -29);
  const [apps, sites, limits, profiles] = await Promise.all([
    api.apps(from, today()).catch(() => []),
    api.websites(from, today()).catch(() => []),
    api.limits().catch(() => []),
    api.profiles().catch(() => []),
  ]);
  const work = profiles.find((p) => p.name === usualProfile("focus")) ?? profiles[0];
  const starts: Command[] = LENGTHS.filter((l) => l.id === "25" || l.id === "50").map((l) => ({
    id: `start:${l.id}`,
    label: `Start a ${l.focusMins} min focus session`,
    hint: "action",
    run: async () => {
      await api.startFocus(quickPlan("focus", l, work?.id ?? null));
      startMusic();
      openPage("dashboard");
    },
  }));
  return [
    ...PAGES,
    ...starts,
    ...limits.map((l) => ({ id: `limit:${l.id}`, label: `Edit ${l.label ?? l.name} limit`, hint: "Guardrails", run: () => openPage("blocking") })),
    ...apps.map((a) => ({ id: `app:${a.id}`, label: a.name, hint: "App · Insights", searchOnly: true, run: () => openPage("applications") })),
    ...sites.map((w) => ({ id: `site:${w.id}`, label: w.domain, hint: "Website · Insights", searchOnly: true, run: () => openPage("applications") })),
  ];
}
