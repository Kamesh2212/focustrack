import type { Report } from "../../lib/types";
import { fmtDuration, hourLabel, weekdayShort } from "../../lib/format";
import { Card } from "../ui";
import { barPx } from "./shared";

const H = 200;

function Legend() {
  const dot = (c: string, t: string) => (
    <span className="inline-flex items-center gap-1.5">
      <span className="h-2 w-2 rounded-sm" style={{ background: c }} />
      {t}
    </span>
  );
  return (
    <span className="flex flex-wrap gap-x-3 text-[11px] text-muted">
      {dot("var(--ft-focus)", "Productive")}
      {dot("var(--ft-neutral)", "Neutral")}
      {dot("var(--ft-distraction)", "Distracting")}
    </span>
  );
}

/** A label under every bar for a week, and under every few bars for a month. */
function dayText(day: string, count: number): string {
  return count <= 7 ? weekdayShort(day) : String(Number(day.slice(8)));
}

/** Stacked productive, neutral and distracting time per day; for one day, the hours instead. */
export function KindsChart({ r }: { r: Report }) {
  const oneDay = r.from === r.to;
  const rows = oneDay
    ? r.hourly.map((secs, h) => ({ key: h, label: hourLabel(h), show: h % 3 === 0, pro: secs, neu: 0, dis: 0 }))
    : r.productivity.map((d, i, all) => ({
        key: d.day,
        label: dayText(d.day, all.length),
        show: all.length <= 12 || i % Math.ceil(all.length / 10) === 0,
        pro: d.productiveSecs,
        neu: d.neutralSecs,
        dis: d.distractingSecs,
      }));
  const max = Math.max(0, ...rows.map((x) => x.pro + x.neu + x.dis));
  const sum = (k: "pro" | "neu" | "dis") => rows.reduce((s, x) => s + x[k], 0);
  const aria = oneDay
    ? `Activity by hour, ${fmtDuration(sum("pro"))} in all`
    : `Time per day by kind: productive ${fmtDuration(sum("pro"))}, neutral ${fmtDuration(sum("neu"))}, distracting ${fmtDuration(sum("dis"))}`;
  return (
    <Card className="min-[900px]:col-span-8" title={oneDay ? "Activity by hour" : "Productive, neutral, distracting"} action={oneDay ? undefined : <Legend />}>
      {max === 0 ? (
        <p className="py-16 text-center text-sm text-muted">No activity in this period.</p>
      ) : (
        <div role="img" aria-label={aria} className="flex items-end gap-[3px] min-[600px]:gap-[10px]">
          {rows.map((x) => (
            <div
              key={x.key}
              className="flex min-w-0 flex-1 flex-col justify-end gap-[3px]"
              title={`${x.label}: ${fmtDuration(x.pro + x.neu + x.dis)}`}
            >
              <div className="flex flex-col justify-end gap-[3px]" style={{ height: H }}>
                {x.dis > 0 && <div className="rounded-md" style={{ height: barPx(x.dis, max, H), background: "var(--ft-distraction)" }} />}
                {x.neu > 0 && <div className="rounded-md" style={{ height: barPx(x.neu, max, H), background: "var(--ft-neutral)" }} />}
                {x.pro > 0 && <div className="rounded-md" style={{ height: barPx(x.pro, max, H), background: "var(--ft-focus)" }} />}
              </div>
              <span className="mt-1.5 h-4 truncate text-center text-[11px] text-muted">{x.show ? x.label : ""}</span>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
