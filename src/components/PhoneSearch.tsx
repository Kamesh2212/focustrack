import { useEffect, useId, useState } from "react";
import { ChevronRight } from "lucide-react";
import { matchCommands, onPaletteRequest, type Command } from "../lib/commands";
import { useBackToClose } from "../lib/hooks";
import { Card, Dialog, ErrorNote } from "./ui";
import { useCommands } from "./useCommands";

/** Jump to anything on a phone (#153): Ctrl K's commands as a full screen. */
export function PhoneSearch() {
  const [open, setOpen] = useState(false);
  const screen = useBackToClose(() => setOpen(false));

  // Subscribed on every render: `screen` is a new object each time.
  useEffect(() =>
    onPaletteRequest(() => {
      screen.show();
      setOpen(true);
    }),
  );

  return open ? <Search onBack={screen.back} onRan={screen.leave} /> : null;
}

/** Mounted only while open, so each opening starts with an empty search. */
function Search({ onBack, onRan }: { onBack: () => void; onRan: () => void }) {
  const [query, setQuery] = useState("");
  const { all, error, pick } = useCommands(onRan);
  // The list scrolls, so nothing is cut off.
  const shown = matchCommands(all, query, Infinity);
  return <SearchScreen query={query} onQuery={setQuery} shown={shown} error={error} onPick={(c) => void pick(c)} onBack={onBack} />;
}

export function SearchScreen({ query, onQuery, shown, error, onPick, onBack }: {
  query: string;
  onQuery: (q: string) => void;
  shown: Command[];
  error: string | null;
  onPick: (c: Command) => void;
  onBack: () => void;
}) {
  const id = useId();
  return (
    <Dialog title="Jump to" onClose={onBack} full>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={id} className="text-xs text-muted">Search</label>
        <input
          id={id}
          value={query}
          onChange={(e) => onQuery(e.target.value)}
          autoComplete="off"
          className="h-12 w-full rounded-xl border border-line-strong bg-canvas px-3 text-sm text-ink"
        />
      </div>
      <ErrorNote error={error} />
      <Card compact>
        {shown.length === 0 ? (
          <p className="break-words text-sm text-muted">Nothing matches “{query}”.</p>
        ) : (
          <ul aria-label="Results" className="flex flex-col gap-1">
            {shown.map((c) => (
              <li key={c.id}>
                <button type="button" onClick={() => onPick(c)} className="flex min-h-[52px] w-full items-center gap-3 rounded-xl text-left">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm text-ink">{c.label}</span>
                    <span className="block truncate text-xs text-muted first-letter:uppercase">{c.hint}</span>
                  </span>
                  <ChevronRight size={18} className="shrink-0 text-muted" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </Dialog>
  );
}
