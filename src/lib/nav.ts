/**
 * Where everything lives (#95): three destinations, each with its pages. The
 * page IDs are the ones links, notifications and `#hash` addresses always used.
 */
export type PageId =
  | "dashboard"
  | "focus"
  | "study"
  | "notes"
  | "overview"
  | "reports"
  | "applications"
  | "websites"
  | "profile"
  | "history"
  | "progress"
  | "settings"
  | "blocking"
  | "limits";

export type SectionId = "productivity" | "analytics" | "profile";

export interface Section {
  id: SectionId;
  label: string;
  /** Opens first. */
  home: PageId;
  /** The tabs. */
  tabs: { id: PageId; label: string }[];
}

export const SECTIONS: Section[] = [
  {
    id: "productivity",
    label: "Productivity",
    home: "dashboard",
    tabs: [
      { id: "dashboard", label: "Today" },
      { id: "focus", label: "Focus" },
      { id: "study", label: "Study" },
      { id: "notes", label: "Notes" },
    ],
  },
  {
    id: "analytics",
    label: "Analytics",
    home: "overview",
    tabs: [
      { id: "overview", label: "Overview" },
      { id: "reports", label: "Reports" },
      { id: "applications", label: "Applications" },
      { id: "websites", label: "Websites" },
    ],
  },
  {
    id: "profile",
    label: "Profile",
    home: "profile",
    tabs: [
      { id: "history", label: "History" },
      { id: "progress", label: "Achievements" },
      { id: "settings", label: "Settings" },
    ],
  },
];

/** Settings has pages of its own. */
export const SETTINGS_PAGES: { id: PageId; label: string }[] = [
  { id: "settings", label: "General" },
  { id: "blocking", label: "Focus & blocking" },
  { id: "limits", label: "Usage limits" },
];

/** The tab a page belongs to (Settings' own pages belong to Settings). */
export function tabOf(page: PageId): PageId {
  return SETTINGS_PAGES.some((p) => p.id === page) ? "settings" : page;
}

export function sectionOf(page: PageId): Section {
  const tab = tabOf(page);
  return SECTIONS.find((s) => s.home === tab || s.tabs.some((t) => t.id === tab)) ?? SECTIONS[0];
}

export function isPage(id: string): id is PageId {
  return SECTIONS.some((s) => s.home === id || s.tabs.some((t) => t.id === id)) || SETTINGS_PAGES.some((p) => p.id === id);
}

/** Opens a page from anywhere in the app. */
export function openPage(id: PageId) {
  window.dispatchEvent(new CustomEvent("ft-navigate", { detail: id }));
}
