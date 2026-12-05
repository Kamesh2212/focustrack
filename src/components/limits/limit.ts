// What the limit editor works on, and the helpers the limit pages share.

import { fmtDuration } from "../../lib/format";
import type { LimitAction, LimitMember, LimitPeriod, LimitReach, LimitStatus } from "../../lib/types";

export type TargetType = "app" | "website";

export interface Draft {
  targetType: TargetType;
  targetId: number | null;
  hours: number;
  minutes: number;
  warnPct: number;
  action: LimitAction;
  enabled: boolean;
  reach: LimitReach;
  /** App groups (#6). */
  label: string;
  members: LimitMember[];
  /** #31: per day or a weekly budget; a day's own limit in minutes (null: the usual one). */
  period: LimitPeriod;
  dayMins: (number | null)[];
}

export const WEEKDAYS = Array.from({ length: 7 }, (_, i) =>
  // 2024-01-01 was a Monday.
  new Date(2024, 0, 1 + i).toLocaleDateString(undefined, { weekday: "short" }),
);

/** What someone typed: an exe, an Android package (com.example.app) or a website. */
export function memberFromText(text: string): LimitMember | null {
  const key = text.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/^www\./, "");
  if (!key || /\s/.test(key)) return null;
  if (key.endsWith(".exe")) return { kind: "app", key };
  if (/^(com|org|net|io|tv|me|app|co|ai|de|uk|in)\.[a-z0-9_]+\.[a-z0-9_.]+$/.test(key) && !/\.(com|org|net|io)$/.test(key)) {
    return { kind: "app", key };
  }
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(key)) return { kind: "website", key };
  return null;
}

/** "tiktok.com, Discord" */
export function memberLabel(m: LimitMember): string {
  return m.kind === "app" ? m.key.replace(/\.exe$/, "") : m.key;
}

export const ACTIONS: { value: LimitAction; label: string; short: string; appDesc: string; siteDesc: string }[] = [
  { value: "notify", label: "Notify only", short: "notifies", appDesc: "Warn me at the warning level and when I reach the limit.", siteDesc: "Warn me at the warning level and when I reach the limit." },
  { value: "warn_then_block", label: "Warn, then block", short: "warns, then blocks", appDesc: "Warn me first; at the limit, give me 1 minute to save, then close the app for the rest of the day.", siteDesc: "Warn me first; at the limit, give me 1 minute, then block the site." },
  { value: "block", label: "Block at the limit", short: "blocks", appDesc: "Close the app as soon as the limit is reached and keep it closed today.", siteDesc: "Block the site as soon as the limit is reached." },
];

export const PRESETS = [15, 30, 60, 90, 120, 180];

/** Text inputs and selects in the limit editor. */
export const FIELD = "rounded-md border border-slate-200 bg-white px-2 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900";

export function emptyDraft(targetType: TargetType = "website"): Draft {
  return {
    targetType,
    targetId: null,
    hours: 1,
    minutes: 0,
    warnPct: 80,
    action: "warn_then_block",
    enabled: true,
    reach: "device",
    label: "",
    members: [],
    period: "day",
    dayMins: Array(7).fill(null),
  };
}

/** The editor's draft for an existing limit. */
export function draftFrom(l: LimitStatus): Draft {
  return {
    targetType: l.targetType,
    targetId: l.targetId,
    hours: Math.floor((l.baseLimitSecs ?? l.dailyLimitSecs) / 3600),
    minutes: Math.round(((l.baseLimitSecs ?? l.dailyLimitSecs) % 3600) / 60),
    period: l.period ?? "day",
    dayMins: l.daySecs?.length === 7 ? l.daySecs.map((s) => (s === null ? null : Math.round(s / 60))) : Array(7).fill(null),
    warnPct: l.warnPct,
    action: l.action,
    enabled: l.enabled,
    reach: l.reach,
    label: l.label ?? "",
    members: l.members ?? [],
  };
}

export /** "Sat 2h · Sun 2h" for a limit's own weekdays. */
function dayPlanText(l: LimitStatus): string {
  return l.daySecs
    .map((s, i) => (s === null ? null : `${WEEKDAYS[i]} ${s === 0 ? "none" : fmtDuration(s)}`))
    .filter(Boolean)
    .join(" · ");
}

