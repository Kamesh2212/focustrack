/**
 * Where everything lives (#111): four places, each with its pages. The page
 * IDs are the ones links, notifications and `#hash` addresses always used.
 */
import { createContext, useContext } from "react";

export type PageId =
  | "dashboard"
  | "focus"
  | "study"
  | "notes"
  | "overview"
  | "reports"
  | "applications"
  | "history"
  | "devices"
  | "blocking"
  | "progress"
  | "settings"
  | "session"
  | "setup";

export type PlaceId = "today" | "insights" | "guardrails" | "you";

export interface Place {
  id: PlaceId;
  label: string;
  /** The tabs; the first opens when the place is picked. */
  tabs: { id: PageId; label: string }[];
}

export const PLACES: Place[] = [
  {
    id: "today",
    label: "Today",
    tabs: [
      { id: "dashboard", label: "Today" },
      { id: "study", label: "Study" },
      { id: "notes", label: "Notes" },
      { id: "focus", label: "Sessions" },
    ],
  },
  {
    id: "insights",
    label: "Insights",
    tabs: [
      { id: "overview", label: "Overview" },
      { id: "applications", label: "Apps & sites" },
      { id: "history", label: "Timeline" },
      { id: "devices", label: "Devices" },
    ],
  },
  {
    id: "guardrails",
    label: "Guardrails",
    tabs: [
      { id: "blocking", label: "Guardrails" },
    ],
  },
  {
    id: "you",
    label: "You",
    tabs: [
      { id: "progress", label: "Progress" },
      { id: "settings", label: "Settings" },
    ],
  },
];

/** Pages that belong to a place without being one of its tabs. */
const SUBPAGES = new Map<string, PlaceId>([["session", "today"], ["setup", "today"]]);

/** Old addresses that still open the page that took their place. */
const ALIASES = new Map<string, PageId>([
  ["limits", "blocking"],
  ["profile", "progress"],
  ["reports", "overview"],
  ["websites", "applications"],
]);

export function placeOf(page: PageId): Place {
  const owner = SUBPAGES.get(page);
  return PLACES.find((p) => p.id === owner || p.tabs.some((t) => t.id === page)) ?? PLACES[0];
}

/** True for a page with no tab of its own, such as New session. */
export function isSubpage(page: PageId): boolean {
  return SUBPAGES.has(page);
}

/** The page an address opens, or null when it names none. */
export function pageFrom(id: string): PageId | null {
  if (PLACES.some((p) => p.tabs.some((t) => t.id === id)) || SUBPAGES.has(id)) return id as PageId;
  return ALIASES.get(id) ?? null;
}

/** What App tells page titles and dialogs: the open page, and whether this is a phone. */
export const PageContext = createContext<{ page: PageId; phone: boolean } | null>(null);

/** Whether to lay the page out for a phone: the platform, not the window's width. */
/** A phone draws the app under the status bar and, turned sideways, under the navigation bar and camera. */
export const PHONE_INSETS =
  "pt-[var(--ft-inset-top,env(safe-area-inset-top))] pl-[var(--ft-inset-left,env(safe-area-inset-left))] pr-[var(--ft-inset-right,env(safe-area-inset-right))]";

export const usePhoneLayout = () => useContext(PageContext)?.phone ?? false;

/** Opens a page from anywhere in the app. */
export function openPage(id: PageId) {
  window.dispatchEvent(new CustomEvent("ft-navigate", { detail: id }));
}

let rulesWanted = false;

/** Opens Guardrails; phones show its Rules screen. */
export function openGuardrailRules() {
  rulesWanted = true;
  openPage("blocking");
}

/** True once after openGuardrailRules. */
export function takeRulesRequest(): boolean {
  const wanted = rulesWanted;
  rulesWanted = false;
  return wanted;
}
