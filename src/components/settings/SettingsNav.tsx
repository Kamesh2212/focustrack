import { Search } from "lucide-react";
import { cx } from "../ui";

export interface GroupLink {
  id: string;
  title: string;
}

/** "Search settings" and a button per group; on narrow screens the buttons wrap as chips. */
export function SettingsNav({
  groups,
  current,
  onPick,
  query,
  onQuery,
}: {
  groups: GroupLink[];
  current: string;
  onPick: (id: string) => void;
  query: string;
  onQuery: (q: string) => void;
}) {
  return (
    <aside aria-label="Settings sections" className="flex w-full flex-col gap-3 md:sticky md:top-4 md:w-[200px] md:flex-none">
      <label className="relative block">
        <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" aria-hidden />
        <input
          type="search"
          aria-label="Search settings"
          placeholder="Search settings"
          value={query}
          onChange={(e) => onQuery(e.target.value)}
          className="h-[38px] w-full rounded-xl border border-line-strong bg-surface pl-9 pr-3 text-[13px] text-ink placeholder:text-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        />
      </label>
      <nav aria-label="Settings groups" className="flex flex-wrap gap-1.5 md:flex-col md:gap-0.5">
        {groups.map((g) => (
          <button
            key={g.id}
            type="button"
            aria-current={g.id === current ? "true" : undefined}
            onClick={() => onPick(g.id)}
            className={cx(
              "rounded-[10px] px-3 py-2 text-left text-[13px] transition-colors max-md:rounded-full max-md:border max-md:border-line-strong max-md:py-1.5",
              g.id === current ? "bg-focus-soft font-medium text-ink max-md:border-transparent" : "text-muted hover:text-ink",
            )}
          >
            {g.title}
          </button>
        ))}
      </nav>
    </aside>
  );
}
