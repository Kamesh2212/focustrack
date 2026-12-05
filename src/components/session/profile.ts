import type { EndEarly } from "../../lib/types";

/** Categories a blocking profile can block. */
export const ALL_CATEGORIES = ["Gaming", "Entertainment", "Social Media", "Communication", "Productivity", "Study", "Education", "Development", "Other"];

/** How a profile lets a session end early. */
export const END_EARLY_TEXT: Record<EndEarly, string> = {
  allow: "Can be ended any time",
  confirm: "Ending early needs a typed confirmation",
  strict: "Ending early needs a request, a 1-minute wait and a typed confirmation",
};

/** Text inputs and selects in session forms. */
export const FIELD = "rounded-md border border-slate-200 bg-white px-2 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900";
