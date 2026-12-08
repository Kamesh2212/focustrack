import type { Report } from "../../lib/types";
import { fmtDuration } from "../../lib/format";
import { changeText, share } from "../../lib/insights";
import { cx } from "../ui";

function Tile({ label, value, hint, tone = "muted" }: { label: string; value: string; hint?: string | null; tone?: "ok" | "muted" }) {
  return (
    <div className="min-w-0 rounded-3xl border border-line bg-surface p-[22px]">
      <div className="text-xs text-muted">{label}</div>
      <p className="tabular mt-1 font-display text-[28px] font-semibold leading-tight">{value}</p>
      {hint && <div className={cx("mt-0.5 text-xs", tone === "ok" ? "text-ok-ink" : "text-muted")}>{hint}</div>}
    </div>
  );
}

/** Four numbers for the period: 1 column on a phone, 2 on a tablet, 4 on a desktop. */
export function Totals({ r }: { r: Report }) {
  const change = changeText(r.activeSecs, r.prevActiveSecs);
  return (
    <section aria-label="Totals" className="grid grid-cols-1 gap-4 min-[600px]:grid-cols-2 min-[1100px]:grid-cols-4">
      <Tile label="Active time" value={fmtDuration(r.activeSecs)} hint={change?.text} tone={change?.tone} />
      <Tile
        label="Daily average"
        value={fmtDuration(r.dailyAvgSecs)}
        hint={`weekdays ${fmtDuration(r.weekdayAvgSecs)} · weekends ${fmtDuration(r.weekendAvgSecs)}`}
      />
      <Tile
        label="Productive share"
        value={`${Math.min(100, share(r.productiveSecs, r.activeSecs))}%`}
        hint={`focused ${fmtDuration(r.focusSecs)} in ${r.focusSessions} session${r.focusSessions === 1 ? "" : "s"}`}
      />
      <Tile label="Idle" value={fmtDuration(r.idleSecs)} hint={`unique active ${fmtDuration(r.uniqueActiveSecs)}`} />
    </section>
  );
}
