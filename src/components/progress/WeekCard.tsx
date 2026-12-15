import { useState } from "react";
import { dayLabel, fmtDuration } from "../../lib/format";
import { delta, goalText, highlights, type DeltaTone } from "../../lib/progress";
import { usePhoneLayout } from "../../lib/nav";
import type { WeekReview } from "../../lib/types";
import { Button, cx } from "../ui";
import { FOCUS_RING } from "../insights/shared";

const TONE: Record<DeltaTone, string> = { ok: "text-ok-ink", distraction: "text-distraction-ink", muted: "text-muted" };

function Tile({ label, value, note, tone, className }: { label: string; value: string; note: string; tone: DeltaTone; className?: string }) {
  return (
    <li className={cx("min-w-0 rounded-2xl bg-sunken p-4", className)}>
      <p className="text-xs text-muted">{label}</p>
      <p className="tabular mb-0.5 mt-1.5 truncate font-display text-2xl font-semibold">{value}</p>
      <span className={cx("text-xs", TONE[tone])}>{note}</span>
    </li>
  );
}

/** "Keep distracting time under 6h this week." */
export function GoalPicker({
  current,
  suggested,
  onGoal,
  onCancel,
}: {
  current: number | null;
  suggested: number;
  onGoal: (mins: number | null) => void;
  onCancel: () => void;
}) {
  // Suggest 20% less than last week, rounded to half an hour.
  const base = Math.max(30, Math.round((suggested * 0.8) / 1800) * 30);
  const [mins, setMins] = useState(current ?? base);
  const phone = usePhoneLayout();
  const size = phone ? "touch" : undefined;
  const choices = Array.from(new Set([base, 60, 180, 300, 420, 600, 840, mins])).sort((a, b) => a - b);
  return (
    <div className="flex flex-col gap-2.5">
      <label className="flex flex-wrap items-center gap-2 text-[13px] text-focus-ink">
        Distracting time under
        <select
          value={mins}
          onChange={(e) => setMins(Number(e.target.value))}
          className={cx("min-w-0 rounded-[10px] border border-line-strong bg-surface px-2 text-[13px] text-ink", phone ? "h-11 w-full" : "h-8", FOCUS_RING)}
        >
          {choices.map((m) => (
            <option key={m} value={m}>
              {fmtDuration(m * 60)}
              {m === base && suggested > 0 ? " (20% less than last week)" : ""}
            </option>
          ))}
        </select>
      </label>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" size={size} onClick={() => onGoal(mins)}>
          {current === null ? "Set goal" : "Save"}
        </Button>
        {current !== null && <Button size={size} onClick={() => onGoal(null)}>Clear goal</Button>}
        <Button size={size} onClick={onCancel}>Cancel</Button>
      </div>
    </div>
  );
}

function GoalBox({ r, onGoal }: { r: WeekReview; onGoal?: (mins: number | null) => void }) {
  const [editing, setEditing] = useState(false);
  const phone = usePhoneLayout();
  const g = goalText(r.goalMins, r.distractingSecs);
  if (!g && !onGoal) return null;
  const pick = (mins: number | null) => {
    setEditing(false);
    onGoal?.(mins);
  };
  return (
    <div className="flex min-w-0 flex-col gap-2 rounded-2xl bg-focus-soft p-4">
      {editing && onGoal ? (
        <GoalPicker current={r.goalMins} suggested={r.prevDistractingSecs} onGoal={pick} onCancel={() => setEditing(false)} />
      ) : g && r.goalMins !== null ? (
        <>
          <div className="flex items-center justify-between gap-3">
            <span className="min-w-0 text-[13px] text-focus-ink">Week goal: distracting time under {fmtDuration(r.goalMins * 60)}</span>
            {onGoal && (
              <button
                type="button"
                onClick={() => setEditing(true)}
                className={cx("shrink-0 rounded-xl border border-line-strong px-3 text-xs font-medium text-ink hover:bg-surface", phone ? "h-11" : "h-[30px]", FOCUS_RING)}
              >
                Change
              </button>
            )}
          </div>
          <div
            className="h-2 overflow-hidden rounded bg-line-strong"
            role="progressbar"
            aria-label="Week goal used"
            aria-valuenow={Math.round(g.usedPct)}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div className={cx("h-full rounded", g.over ? "bg-distraction" : "bg-focus")} style={{ width: `${Math.max(2, g.usedPct)}%` }} />
          </div>
          <span className={cx("text-xs", g.over ? "text-distraction-ink" : "text-muted")}>{g.text}</span>
        </>
      ) : (
        <>
          <span className="text-[13px] text-focus-ink">No goal for this week yet.</span>
          <span>
            <Button size={phone ? "touch" : undefined} onClick={() => setEditing(true)}>Set a goal for the week</Button>
          </span>
        </>
      )}
    </div>
  );
}

/**
 * The week's numbers against the week before, its highlights and the week goal.
 * Shows last week's review instead while `showingLast` is on.
 */
export function WeekCard({
  r,
  showingLast,
  onToggle,
  onGoal,
}: {
  r: WeekReview;
  showingLast: boolean;
  onToggle: () => void;
  /** Set or clear this week's goal; left out for last week. */
  onGoal?: (mins: number | null) => void;
}) {
  const title = showingLast ? "Last week" : r.partial ? "This week so far" : "This week";
  const onScreen = delta(r.activeSecs, r.prevActiveSecs, "less");
  const productive = delta(r.productiveSecs, r.prevProductiveSecs, "more");
  const distracting = delta(r.distractingSecs, r.prevDistractingSecs, "less");
  const lines = highlights(r);
  const phone = usePhoneLayout();
  return (
    <section aria-label={title} className={cx("flex min-w-0 flex-col rounded-3xl border border-line bg-surface", phone ? "gap-3 p-4" : "gap-3.5 p-[22px]")}>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h2 className="font-display text-base font-semibold">
          {title}{" "}
          <span className="font-sans text-[13px] font-normal text-muted">
            · {dayLabel(r.from)} – {dayLabel(r.to)}
          </span>
        </h2>
        <button
          type="button"
          aria-pressed={showingLast}
          onClick={onToggle}
          className={cx("rounded text-xs text-focus-ink hover:underline", phone && "min-h-11", FOCUS_RING)}
        >
          {showingLast ? "Back to this week" : "Last week's review"}
        </button>
      </div>
      <ul className={cx("grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5", phone ? "gap-2" : "gap-3")}>
        <Tile label="On screen" value={fmtDuration(r.activeSecs)} note={onScreen.text} tone={onScreen.tone} />
        <Tile label="Productive" value={fmtDuration(r.productiveSecs)} note={productive.text} tone={productive.tone} />
        <Tile label="Distracting" value={fmtDuration(r.distractingSecs)} note={distracting.text} tone={distracting.tone} />
        <Tile
          label="Focused"
          value={fmtDuration(r.focusSecs)}
          note={`${r.focusSessions} ${r.focusSessions === 1 ? "session" : "sessions"}`}
          tone="muted"
        />
        <Tile
          label="Urges let go"
          value={r.urges > 0 ? `${r.urgesResisted} of ${r.urges}` : "0"}
          note={r.urges > 0 ? "at the pause screen" : "no urges"}
          tone="muted"
          // Five tiles in two columns: the last takes the whole row.
          className={phone ? "col-span-2 sm:col-span-1" : undefined}
        />
      </ul>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <ul className="flex flex-col gap-2 text-[13px] leading-normal lg:col-span-7">
          {lines.map((h) => (
            <li key={h.text} className={cx("flex items-center gap-2.5", phone && "min-w-0 break-words [overflow-wrap:anywhere]")}>
              <span aria-hidden className={cx("h-2 w-2 shrink-0 rounded-full", h.tone === "ok" ? "bg-ok" : "bg-distraction")} />
              {h.text}
            </li>
          ))}
        </ul>
        <div className="lg:col-span-5">
          <GoalBox key={r.from} r={r} onGoal={onGoal} />
        </div>
      </div>
    </section>
  );
}
