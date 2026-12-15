import type { EndEarly, Profile } from "../../lib/types";

/** Categories a blocking profile can block. */
export const ALL_CATEGORIES = ["Gaming", "Entertainment", "Social Media", "Communication", "Productivity", "Study", "Education", "Development", "Other"];

/** How a profile lets a session end early. */
export const END_EARLY_TEXT: Record<EndEarly, string> = {
  allow: "Can be ended any time",
  confirm: "Ending early needs a typed confirmation",
  strict: "Ending early needs a request, a 1-minute wait and a typed confirmation",
};

/** A new profile's starting point. */
export function newProfile(): Profile {
  return {
    id: null,
    name: "",
    mode: "block",
    categories: ["Gaming", "Entertainment", "Social Media"],
    apps: [],
    sites: [],
    unblockOnBreaks: false,
    endEarly: "confirm",
    builtin: false,
  };
}

/** Why the profile can't be saved yet, or null. */
export function profileError(p: Profile): string | null {
  return p.name.trim() ? null : "Give the profile a name.";
}

/** Turns a category on or off. */
export function toggleCategory(p: Profile, c: string): Profile {
  return { ...p, categories: p.categories.includes(c) ? p.categories.filter((x) => x !== c) : [...p.categories, c] };
}

/**
 * Adds what someone typed: an app when it ends in `.exe`, is an installed app's exe name (lower case) or
 * reads as an Android package ("com.example.app": the phone has no installed list), otherwise a website, reduced to its domain ("https://www.reddit.com/r/x" is "reddit.com").
 */
export function addProfileItem(p: Profile, text: string, installedExes: string[]): Profile {
  const raw = text.trim().toLowerCase();
  if (!raw) return p;
  // Only com/org/net: "app.notion.so" is a website.
  const androidApp = /^(com|org|net)(\.[a-z0-9_]+){2,}$/.test(raw) && !/\.(com|org|net|io)$/.test(raw);
  if (raw.endsWith(".exe") || installedExes.includes(raw) || androidApp) {
    return p.apps.includes(raw) ? p : { ...p, apps: [...p.apps, raw] };
  }
  const site = raw.replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "");
  return !site || p.sites.includes(site) ? p : { ...p, sites: [...p.sites, site] };
}
