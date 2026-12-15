import type { Report } from "../../lib/types";
import { fmtDuration } from "../../lib/format";
import { changeText, share } from "../../lib/insights";
import { usePhoneLayout } from "../../lib/nav";
import { cx } from "../ui";

function Tile({ label, value, hint, tone = "muted", wide }: { label: string; value: string; hint?: string | null; tone?: "ok" | "muted"; wide?: boolean }) {
  const phone = usePhoneLayout();
  return (
    <div className={cx("min-w-0 rounded-3xl border border-line bg-surface", phone ? "p-4" : "p-[22px]", wide && "col-span-2")}>
      <div className="text-xs text-muted">{label}</div>
      <p className={cx("tabular mt-1 font-display font-semibold leading-tight", phone ? "text-[22px]" : "text-[28px]")}>{value}</p>
      {hint && <div className={cx("mt-0.5 text-xs", tone === "ok" ? "text-ok-ink" : "text-muted")}>{hint}</div>}
    </div>
  );
}

/** Numbers for the period. Phones: two columns, with the kinds and weekday figures on their own cards. */
export function Totals({ r }: { r: Report }) {
  const phone = usePhoneLayout();
  const change = changeText(r.activeSecs, r.prevActiveSecs);
  if (phone) {
    return (
      <section aria-label="Totals" className="grid grid-cols-2 gap-2">
        <Tile label="Active time" value={fmtDuration(r.activeSecs)} hint={change?.text} tone={change?.tone} />
        <Tile label="Daily average" value={fmtDuration(r.dailyAvgSecs)} />
        <Tile label="Focused" value={fmtDuration(r.focusSecs)} />
        <Tile label="Sessions" value={String(r.focusSessions)} />
        {r.idleSecs > 0 && <Tile wide label="Idle" value={fmtDuration(r.idleSecs)} hint={`unique active ${fmtDuration(r.uniqueActiveSecs)}`} />}
      </section>
    );
  }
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
