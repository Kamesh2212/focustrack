// The Apps & sites page's one list (#118): apps and websites together, a
// website absorbing the phone app that is the same service.

import type { AppSite, AppUsage, CategoryKind, DeviceSecs, LimitAction, LimitStatus, SiteUsage } from "./types";

export type Show = "all" | "app" | "website";

export interface Item {
  kind: "app" | "website";
  /** The app row's id, or the website's. */
  id: number;
  /** Every row this one stands for: an app on several platforms, else just `id`. */
  ids: number[];
  /** What limits use: an app's exe name (lower-case) or a website's domain. */
  key: string;
  name: string;
  sub: string;
  categoryId: number | null;
  category: string;
  color: string;
  catKind: CategoryKind;
  secs: number;
  devices: DeviceSecs[];
  /** Names of the phone apps folded into this website. */
  mergedApps: string[];
}

function addDevices(a: DeviceSecs[], b: DeviceSecs[]): DeviceSecs[] {
  const out = a.map((d) => ({ ...d }));
  for (const d of b) {
    const same = out.find((x) => x.id === d.id);
    if (same) same.secs += d.secs;
    else out.push({ ...d });
  }
  return out;
}

function appItem(a: AppUsage): Item {
  return {
    kind: "app",
    id: a.id,
    ids: a.members.length ? a.members : [a.id],
    key: a.exeName.toLowerCase(),
    name: a.name,
    sub: a.members.length > 1 ? `${a.exeName} and ${a.members.length - 1} more (other platforms)` : a.exeName,
    categoryId: a.categoryId,
    category: a.category,
    color: a.color,
    catKind: a.kind,
    secs: a.secs,
    devices: a.devices,
    mergedApps: [],
  };
}

function siteItem(s: SiteUsage): Item {
  return {
    kind: "website",
    id: s.id,
    ids: [s.id],
    key: s.domain.toLowerCase(),
    name: s.domain,
    sub: "website",
    categoryId: s.categoryId,
    category: s.category,
    color: s.color,
    catKind: s.kind,
    secs: s.secs,
    devices: s.devices,
    mergedApps: [],
  };
}

/** The sub-line of a website that took in phone apps: "website + YouTube app on Pixel 8". */
function mergedSub(apps: string[], deviceNames: string[]): string {
  const on = deviceNames.length ? ` on ${deviceNames.join(", ")}` : "";
  return `website + ${apps.join(", ")} app${apps.length > 1 ? "s" : ""}${on}`;
}

/**
 * One list, most time first. An app whose package is mapped to a domain that
 * has a website row is folded into that row; a mapped app without one stays.
 */
export function mergeItems(apps: AppUsage[], sites: SiteUsage[], appSites: AppSite[]): Item[] {
  const sitesByDomain = new Map(sites.map((s) => [s.domain.toLowerCase(), siteItem(s)]));
  const domainsOf = new Map<string, string[]>();
  for (const p of appSites) {
    const k = p.package.toLowerCase();
    domainsOf.set(k, [...(domainsOf.get(k) ?? []), p.domain.toLowerCase()]);
  }

  const items: Item[] = [];
  const phoneDevices = new Map<string, string[]>();
  for (const a of apps) {
    const site = (domainsOf.get(a.exeName.toLowerCase()) ?? []).map((d) => sitesByDomain.get(d)).find(Boolean);
    if (!site) {
      items.push(appItem(a));
      continue;
    }
    site.secs += a.secs;
    site.devices = addDevices(site.devices, a.devices);
    site.mergedApps.push(a.name);
    const names = phoneDevices.get(site.key) ?? [];
    for (const d of a.devices) if (!names.includes(d.name)) names.push(d.name);
    phoneDevices.set(site.key, names);
  }
  for (const site of sitesByDomain.values()) {
    if (site.mergedApps.length) site.sub = mergedSub(site.mergedApps, phoneDevices.get(site.key) ?? []);
    items.push(site);
  }
  return items.sort((a, b) => b.secs - a.secs);
}

/** The Show switch and the search box (name, exe or domain, category). Rows with no time only match a search. */
export function filterItems(items: Item[], show: Show, query: string): Item[] {
  const q = query.trim().toLowerCase();
  return items.filter(
    (i) =>
      (show === "all" || i.kind === show) &&
      (i.secs > 0 || q !== "") &&
      (!q || `${i.name} ${i.key} ${i.category}`.toLowerCase().includes(q)),
  );
}

/** The limit that covers an item: its own (same key) or a group it is a member of. */
export function limitFor(item: Item, limits: LimitStatus[]): LimitStatus | null {
  const own = limits.find((l) => l.targetType === item.kind && l.key.toLowerCase() === item.key);
  if (own) return own;
  return limits.find((l) => l.members.some((m) => m.kind === item.kind && m.key.toLowerCase() === item.key)) ?? null;
}

const ACTION_WORDS: Record<LimitAction, string> = {
  notify: "notifies",
  block: "blocks",
  warn_then_block: "warns, then blocks",
};

/** "Weekly limit: 3h 30m of 5h · warns, then blocks". */
export function limitText(l: LimitStatus, fmt: (secs: number) => string): string {
  return `${l.period === "week" ? "Weekly" : "Daily"} limit: ${fmt(l.usedSecs)} of ${fmt(l.dailyLimitSecs)} · ${ACTION_WORDS[l.action]}`;
}

/** One day's time for an item: its own row that day, plus the phone apps folded into it. */
export function daySecs(item: Item, appsOfDay: AppUsage[], sitesOfDay: SiteUsage[]): number {
  if (item.kind === "app") {
    return appsOfDay.filter((a) => a.members.some((m) => item.ids.includes(m)) || item.ids.includes(a.id)).reduce((s, a) => s + a.secs, 0);
  }
  const site = sitesOfDay.find((s) => s.id === item.id);
  const merged = appsOfDay.filter((a) => item.mergedApps.includes(a.name)).reduce((s, a) => s + a.secs, 0);
  return (site?.secs ?? 0) + merged;
}

/** The line under a name on phones: where the time was spent. */
export function whereText(item: Item, devices: { id: string; name: string; current: boolean }[]): string {
  if (item.mergedApps.length) return item.sub;
  if (item.kind === "website") return "Sites from your computers";
  // With one device there is no split per row.
  const used = item.devices.length ? item.devices.filter((d) => d.secs > 0) : devices.length === 1 ? devices : [];
  const names = used.map((d) => (devices.find((x) => x.id === d.id)?.current ? "This phone" : d.name));
  return names.join(", ") || item.sub;
}

/** What one device's time was spent in, when phone apps were folded into a website. */
export function partText(item: Item, platform: string): string | null {
  if (!item.mergedApps.length) return null;
  return platform === "android" ? `${item.mergedApps.join(", ")} app` : item.name;
}
