import { Check } from "lucide-react";
import { fmtDuration } from "../../lib/format";
import type { GoalStatus } from "../../lib/types";
import { Meter, cx, type Tone } from "../ui";

const METER_DOT: Record<Tone, string> = { focus: "bg-focus", distraction: "bg-distraction", ok: "bg-ok" };

function progressText(g: GoalStatus): string {
  if (g.kind === "custom") return g.state === "achieved" ? "Done" : "To do";
  return g.kind === "min_focus_sessions" ? `${g.current} of ${g.target}` : `${fmtDuration(g.current)} of ${fmtDuration(g.target)}`;
}

/** Amber for an "at most" goal that's over or nearly there; green once done. */
function toneOf(g: GoalStatus, pct: number): Tone {
  if (g.state === "exceeded" || (g.kind.startsWith("max") && pct >= 80)) return "distraction";
  return g.state === "achieved" ? "ok" : "focus";
}

export function GoalRow({ g, onToggle }: { g: GoalStatus; onToggle: (g: GoalStatus) => void }) {
  if (g.kind === "custom") {
    const done = g.state === "achieved";
    return (
      <label className="flex items-center gap-2.5 text-[13px]">
        <input type="checkbox" checked={done} disabled={!g.enabled} onChange={() => onToggle(g)} className="h-[18px] w-[18px] shrink-0 accent-[var(--ft-focus)]" />
        <span title={g.label} className={cx("truncate", done && "text-muted line-through")}>{g.label}</span>
      </label>
    );
  }
  const pct = Math.min(100, (g.current / Math.max(1, g.target)) * 100);
  const over = g.state === "exceeded";
  return (
    <div>
      <div className="flex items-baseline gap-2 text-[13px]">
        {g.state === "achieved" && <Check size={14} className="shrink-0 self-center text-ok-ink" aria-label="Done" />}
        <span title={g.label} className="truncate">{g.label}</span>
        <span className={cx("tabular ml-auto shrink-0 text-xs", over ? "text-distraction-ink" : "text-muted")}>
          {over ? `${progressText(g)} · over` : progressText(g)}
        </span>
      </div>
      <div className="mt-[7px]">
        <Meter pct={pct} tone={toneOf(g, pct)} />
      </div>
      {g.byDevice.length > 1 && (
        <div className="tabular mt-1 text-[11px] text-muted">
          {g.byDevice.map((d) => `${d.name} ${g.kind === "min_focus_sessions" ? d.current : fmtDuration(d.current)}`).join(" · ")}
        </div>
      )}
    </div>
  );
}

/** A phone's goal row: tap the text to edit; to-dos have a tick box, the rest show how far along they are. */
export function PhoneGoalRow({ g, onToggle, onEdit }: { g: GoalStatus; onToggle: (g: GoalStatus) => void; onEdit: () => void }) {
  const custom = g.kind === "custom";
  const done = g.state === "achieved";
  const pct = Math.min(100, (g.current / Math.max(1, g.target)) * 100);
  const dot = custom && !done ? "bg-muted" : METER_DOT[custom ? "ok" : toneOf(g, pct)];
  return (
    <div className="flex min-h-[52px] items-center gap-3">
      <span aria-hidden className={cx("h-2.5 w-2.5 shrink-0 rounded-full", dot)} />
      <button type="button" onClick={onEdit} className="min-h-11 min-w-0 flex-1 text-left">
        <span className="sr-only">Edit goal: </span>
        <span title={g.label} className={cx("block truncate text-sm", custom && done && "text-muted line-through")}>{g.label}</span>
        <span className="tabular block text-xs text-muted">{g.enabled ? progressText(g) : "Off"}</span>
      </button>
      {custom ? (
        <label className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] border border-line-strong">
          <input type="checkbox" checked={done} disabled={!g.enabled} onChange={() => onToggle(g)} aria-label={`Tick off: ${g.label}`} className="h-[18px] w-[18px] accent-[var(--ft-focus)]" />
        </label>
      ) : (
        <span className={cx("tabular shrink-0 text-[13px]", g.state === "exceeded" ? "text-distraction-ink" : done ? "text-ok-ink" : "text-muted")}>
          {g.state === "exceeded" ? "Over" : done ? "Done" : `${Math.round(pct)}%`}
        </span>
      )}
    </div>
  );
}
