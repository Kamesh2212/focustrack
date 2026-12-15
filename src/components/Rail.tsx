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
export function BottomNav({ current, onPick, phone }: { current: PlaceId; onPick: (p: Place) => void; phone?: boolean }) {
  return (
    <nav
      aria-label="Main"
      className={cx("flex shrink-0 border-t border-line pb-[var(--ft-inset-bottom,env(safe-area-inset-bottom))] md:hidden", phone ? "bg-canvas" : "bg-surface")}
    >
      {PLACES.map((p) => {
        const Icon = PLACE_ICONS[p.id];
        const on = p.id === current;
        return (
          <button
            key={p.id}
            type="button"
            onClick={() => onPick(p)}
            aria-current={on ? "page" : undefined}
            className={cx(
              "flex flex-1 flex-col items-center",
              phone ? "h-[72px] justify-center gap-1 text-[11px]" : "gap-0.5 py-2 text-xs",
              on ? cx("text-focus-ink", !phone && "font-semibold") : "text-muted",
            )}
          >
            <span className={cx("flex items-center justify-center rounded-full", phone ? "h-7 w-14" : "h-7 w-12", on && "bg-focus-soft")}>
              <Icon size={20} strokeWidth={phone ? 1.8 : 2} aria-hidden />
            </span>
            {p.label}
          </button>
        );
      })}
    </nav>
  );
}
