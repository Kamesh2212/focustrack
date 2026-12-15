import { createContext, useContext, type ReactNode } from "react";
import type { Loaded } from "../../lib/hooks";
import { usePhoneLayout } from "../../lib/nav";
import type { BrowserStatus, Settings } from "../../lib/types";

/** Selects on the settings page. */
export const SELECT =
  "h-[34px] rounded-[10px] border border-line-strong bg-canvas px-2.5 text-[13px] text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-focus";

/** The same, tall enough for a finger. */
export const TOUCH_SELECT = `${SELECT} min-h-11`;

/**
 * Runs a settings change, then reloads the settings. `ok`: the note to show
 * when it worked, or how to word it from what the change answered.
 */
export type Run = <T>(fn: () => Promise<T>, ok?: string | ((result: T) => string)) => Promise<void>;

/** The browser extensions' status, loaded once by the page (null on phones). */
export type BrowserLoad = Loaded<BrowserStatus | null>;

/** What every group of settings rows gets. */
export interface CardProps {
  s: Settings;
  run: Run;
}

/** The text typed in "Search settings"; rows that don't match render nothing. */
export const SettingsSearch = createContext("");

/** Whether a row matches the search: title, a text description or keywords, ignoring case. */
export function rowMatches(q: string, title: string, desc?: ReactNode, keywords?: string): boolean {
  const needle = q.trim().toLowerCase();
  if (!needle) return true;
  const hay = [title, typeof desc === "string" ? desc : "", keywords ?? ""].join(" ").toLowerCase();
  return hay.includes(needle);
}

/** One setting: its name and what it does, and its control on the right (under it when narrow). */
export function SettingRow({
  title,
  desc,
  keywords,
  below,
  children,
}: {
  title: string;
  desc?: ReactNode;
  /** More words the search finds this row by. */
  keywords?: string;
  /** Extra content under the row, full width (notes, set-up steps). */
  below?: ReactNode;
  children?: ReactNode;
}) {
  const q = useContext(SettingsSearch);
  const phone = usePhoneLayout();
  if (!rowMatches(q, title, desc, keywords)) return null;
  if (phone)
    return (
      <div data-setting-row className="py-1.5">
        <div className="flex min-h-13 flex-wrap items-center gap-x-3 gap-y-2">
          <div className="min-w-0 flex-[1_1_150px] break-words">
            <p className="text-sm">{title}</p>
            {desc && <div className="mt-0.5 text-xs text-muted">{desc}</div>}
          </div>
          {children}
        </div>
        {below && <div className="mt-2 empty:hidden">{below}</div>}
      </div>
    );
  return (
    <div data-setting-row className="border-b border-line py-3.5 last:border-0">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="min-w-0 flex-[1_1_240px]">
          <p className="text-sm">{title}</p>
          {desc && <div className="mt-[3px] text-xs leading-[1.45] text-muted">{desc}</div>}
        </div>
        {children}
      </div>
      {below && <div className="mt-3">{below}</div>}
    </div>
  );
}

/**
 * A block that is not a single row (a phone card, the account panel) but
 * that the search and the group still count as one.
 */
export function SettingBlock({ title, keywords, children }: { title: string; keywords?: string; children: ReactNode }) {
  const q = useContext(SettingsSearch);
  if (!rowMatches(q, title, undefined, keywords)) return null;
  return (
    <div data-setting-row data-setting-block className="min-w-0">
      {children}
    </div>
  );
}

/**
 * One titled group of settings. `before`: blocks shown above the rows' card.
 * The group hides itself when no row in it renders (search, platform).
 */
export function SettingsGroup({
  id,
  title,
  before,
  children,
}: {
  id: string;
  title: string;
  before?: ReactNode;
  children?: ReactNode;
}) {
  const headingId = `settings-${id}-title`;
  if (usePhoneLayout())
    return (
      <section
        id={`settings-${id}`}
        data-settings-group={id}
        aria-labelledby={headingId}
        className="min-w-0 rounded-3xl bg-surface p-4 [&:not(:has([data-setting-row]))]:hidden"
      >
        <h2 id={headingId} className="mb-1 text-[13px] font-semibold text-muted">
          {title}
        </h2>
        {before}
        {children}
      </section>
    );
  return (
    <section
      id={`settings-${id}`}
      data-settings-group={id}
      aria-labelledby={headingId}
      className="scroll-mt-4 [&:not(:has([data-setting-row]))]:hidden"
    >
      <h2 id={headingId} className="mb-2.5 font-display text-base font-semibold">
        {title}
      </h2>
      <div className="flex flex-col gap-4">
        {before}
        <div className="rounded-[18px] border border-line bg-surface px-5 py-1 [&:not(:has([data-setting-row]))]:hidden">
          {children}
        </div>
      </div>
    </section>
  );
}
