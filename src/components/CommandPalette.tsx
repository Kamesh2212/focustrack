import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { Search } from "lucide-react";
import { api } from "../lib/api";
import { addDays, today } from "../lib/format";
import { logged } from "../lib/logged";
import { PLACES, openPage } from "../lib/nav";
import { matchCommands, onPaletteRequest, type Command } from "../lib/commands";
import { LENGTHS, quickPlan, usualProfile } from "../lib/session";
import { startSessionMusic } from "./FocusMusic";
import { cx } from "./ui";

const PAGES: Command[] = PLACES.flatMap((place) =>
  place.tabs.map((t) => ({
    id: `page:${t.id}`,
    label: t.label,
    hint: t.label === place.label ? place.label : `${place.label} page`,
    run: () => openPage(t.id),
  })),
);

/** Everything the palette offers: pages and actions now, apps, sites and limits once loaded. */
async function loadCommands(): Promise<Command[]> {
  const from = addDays(today(), -29);
  const [apps, sites, limits, profiles] = await Promise.all([
    api.apps(from, today()).catch(() => []),
    api.websites(from, today()).catch(() => []),
    api.limits().catch(() => []),
    api.profiles().catch(() => []),
  ]);
  const work = profiles.find((p) => p.name === usualProfile("focus")) ?? profiles[0];
  const starts: Command[] = LENGTHS.filter((l) => l.id === "25" || l.id === "50").map((l) => ({
    id: `start:${l.id}`,
    label: `Start a ${l.focusMins} min focus session`,
    hint: "action",
    run: async () => {
      await api.startFocus(quickPlan("focus", l, work?.id ?? null));
      startSessionMusic();
      openPage("dashboard");
    },
  }));
  return [
    ...PAGES,
    ...starts,
    ...limits.map((l) => ({ id: `limit:${l.id}`, label: `Edit ${l.label ?? l.name} limit`, hint: "Guardrails", run: () => openPage("blocking") })),
    ...apps.map((a) => ({ id: `app:${a.id}`, label: a.name, hint: "App · Insights", searchOnly: true, run: () => openPage("applications") })),
    ...sites.map((w) => ({ id: `site:${w.id}`, label: w.domain, hint: "Website · Insights", searchOnly: true, run: () => openPage("applications") })),
  ];
}

/** Ctrl K (#111): jump to any page, app or site, or run an action. */
export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const back = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => {
          if (!o) back.current = document.activeElement as HTMLElement | null;
          return !o;
        });
      }
    };
    window.addEventListener("keydown", onKey);
    const off = onPaletteRequest(() => {
      back.current = document.activeElement as HTMLElement | null;
      setOpen(true);
    });
    return () => {
      window.removeEventListener("keydown", onKey);
      off();
    };
  }, []);

  if (!open) return null;
  const close = () => {
    setOpen(false);
    back.current?.focus?.();
  };
  return <Palette onClose={close} />;
}

/** Mounted only while open, so each opening starts with an empty search. */
function Palette({ onClose }: { onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [all, setAll] = useState<Command[]>(PAGES);
  const [active, setActive] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const listId = useId();

  useEffect(() => {
    loadCommands().then(setAll).catch(logged("Ctrl K: commands"));
  }, []);

  const shown = matchCommands(all, query);
  const pick = async (c: Command | undefined) => {
    if (!c || busy) return;
    setBusy(true);
    setError(null);
    try {
      await c.run();
      onClose();
    } catch (e) {
      setError(String(e).replace(/^Error: /, ""));
    } finally {
      setBusy(false);
    }
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActive((i) => (shown.length ? (i + step + shown.length) % shown.length : 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      void pick(shown[active]);
    } else if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    } else if (e.key === "Tab") {
      e.preventDefault(); // stay in the palette until it closes
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 px-4 pt-[15vh]" onMouseDown={() => onClose()}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Jump to anything"
        onMouseDown={(e) => e.stopPropagation()}
        className="w-full max-w-xl overflow-hidden rounded-[18px] border border-line-strong bg-surface shadow-2xl"
      >
        <div className="flex items-center gap-3 border-b border-line px-4 py-3.5">
          <Search size={16} className="shrink-0 text-muted" aria-hidden />
          <input
            autoFocus
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-activedescendant={shown[active] ? `${listId}-${active}` : undefined}
            aria-label="Jump to a page, app or site, or run an action"
            placeholder="Jump to a page, app or site…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={onKey}
            className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted"
          />
          <kbd className="rounded-md border border-line-strong px-1.5 text-[11px] text-muted">Esc</kbd>
        </div>
        {error && <p role="alert" className="px-4 pt-3 text-sm text-distraction-ink">{error}</p>}
        <ul id={listId} role="listbox" aria-label="Results" className="max-h-[50vh] overflow-y-auto p-2 text-[13px]">
          {shown.map((c, i) => (
            <li
              key={c.id}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseMove={() => setActive(i)}
              onClick={() => void pick(c)}
              className={cx("flex cursor-pointer items-center gap-3 rounded-[10px] p-2.5", i === active && "bg-focus-soft/60")}
            >
              <span className="min-w-0 flex-1 truncate">{c.label}</span>
              <span className="shrink-0 text-xs text-muted">{c.hint}</span>
            </li>
          ))}
          {shown.length === 0 && <li className="p-2.5 text-muted">Nothing matches “{query}”.</li>}
        </ul>
      </div>
    </div>
  );
}
