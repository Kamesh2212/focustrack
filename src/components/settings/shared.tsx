import type { ReactNode } from "react";
import type { Settings } from "../../lib/types";

/** Selects on the settings page. */
export const SELECT = "rounded-md border border-slate-200 bg-white px-2 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900";

/**
 * Runs a settings change, then reloads the settings. `ok`: the note to show
 * when it worked, or how to word it from what the change answered.
 */
export type Run = <T>(fn: () => Promise<T>, ok?: string | ((result: T) => string)) => Promise<void>;

/** What every settings card gets. */
export interface CardProps {
  s: Settings;
  run: Run;
}

/** One setting: its name and what it does, and its control. */
export function Row({ title, desc, children }: { title: string; desc?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 py-3.5 last:border-0 dark:border-slate-800/60">
      <div className="min-w-0 max-w-xl">
        <div className="text-sm font-medium">{title}</div>
        {desc && <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{desc}</div>}
      </div>
      {children}
    </div>
  );
}
