import { BarChart3, ShieldCheck, Sun, Timer, User, type LucideIcon } from "lucide-react";
import { PLACES, type Place, type PlaceId } from "../lib/nav";
import { cx } from "./ui";

export const PLACE_ICONS: Record<PlaceId, LucideIcon> = { today: Sun, insights: BarChart3, guardrails: ShieldCheck, you: User };

export function Logo({ withName = false }: { withName?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-focus text-on-focus">
        <Timer size={18} strokeWidth={2.4} aria-hidden />
      </span>
      {withName && <span className="font-display text-lg font-semibold tracking-tight">FocusTrack</span>}
    </span>
  );
}

function RailItem({ place, current, onPick }: { place: Place; current: boolean; onPick: (p: Place) => void }) {
  const Icon = PLACE_ICONS[place.id];
  return (
    <button
      type="button"
      onClick={() => onPick(place)}
      aria-current={current ? "page" : undefined}
      className={cx(
        "group flex w-[76px] flex-col items-center gap-1 rounded-xl py-2 text-[11px] transition-colors focus-visible:outline-2 focus-visible:outline-focus",
        current ? "font-semibold text-focus-ink" : "text-muted hover:text-ink",
      )}
    >
      <span className={cx("flex h-8 w-[52px] items-center justify-center rounded-full", current ? "bg-focus-soft" : "group-hover:bg-sunken")}>
        <Icon size={20} strokeWidth={1.8} aria-hidden />
      </span>
      {place.label}
    </button>
  );
}

/**
 * The rail (#111): Today, Insights and Guardrails at the top; You at the
 * bottom, above whether tracking is on.
 */
export function Rail({ current, onPick, paused, note }: { current: PlaceId; onPick: (p: Place) => void; paused: boolean; note: string }) {
  const top = PLACES.filter((p) => p.id !== "you");
  const you = PLACES.find((p) => p.id === "you");
  return (
    <nav aria-label="Main" className="hidden w-[88px] shrink-0 flex-col items-center gap-1.5 border-r border-line bg-canvas py-5 md:flex">
      <button type="button" onClick={() => onPick(PLACES[0])} className="mb-4 rounded-xl" aria-label="FocusTrack: open Today">
        <Logo />
      </button>
      {top.map((p) => (
        <RailItem key={p.id} place={p} current={p.id === current} onPick={onPick} />
      ))}
      <div className="mt-auto flex flex-col items-center gap-2.5">
        {you && <RailItem place={you} current={you.id === current} onPick={onPick} />}
        <span role="status" title={note} className="flex items-center gap-1.5 text-[10px] text-muted">
          <span className={cx("h-[7px] w-[7px] rounded-full", paused ? "bg-distraction" : "bg-ok")} aria-hidden />
          {paused ? "Paused" : "Tracking"}
          <span className="sr-only">. {note}</span>
        </span>
      </div>
    </nav>
  );
}

/** Phones and narrow windows: the places at the bottom, in reach. */
export function BottomNav({ current, onPick }: { current: PlaceId; onPick: (p: Place) => void }) {
  return (
    <nav aria-label="Main" className="flex shrink-0 border-t border-line bg-surface pb-[var(--ft-inset-bottom,env(safe-area-inset-bottom))] md:hidden">
      {PLACES.map((p) => {
        const Icon = PLACE_ICONS[p.id];
        const on = p.id === current;
        return (
          <button
            key={p.id}
            type="button"
            onClick={() => onPick(p)}
            aria-current={on ? "page" : undefined}
            className={cx("flex flex-1 flex-col items-center gap-0.5 py-2 text-xs", on ? "font-semibold text-focus-ink" : "text-muted")}
          >
            <span className={cx("flex h-7 w-12 items-center justify-center rounded-full", on && "bg-focus-soft")}>
              <Icon size={20} aria-hidden />
            </span>
            {p.label}
          </button>
        );
      })}
    </nav>
  );
}

/** The pages of the current place, as tabs under the update banner. */
export function PlaceTabs({ place, page, onPick }: { place: Place; page: string; onPick: (id: Place["tabs"][number]["id"]) => void }) {
  if (place.tabs.length < 2) return null;
  return (
    <nav aria-label={`${place.label} pages`} className="mb-6 flex gap-6 overflow-x-auto overflow-y-hidden border-b border-line">
      {place.tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          aria-current={page === t.id ? "page" : undefined}
          onClick={() => onPick(t.id)}
          className={cx(
            "-mb-px whitespace-nowrap border-b-2 px-0.5 py-2 text-sm transition-colors",
            page === t.id ? "border-focus font-semibold text-ink" : "border-transparent text-muted hover:text-ink",
          )}
        >
          {t.label}
        </button>
      ))}
    </nav>
  );
}
