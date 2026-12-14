import type { WeekRow } from "../../lib/guardrails";
import { bandText } from "../../lib/guardrails";
import { usePhoneLayout } from "../../lib/nav";
import { Card, cx } from "../ui";

const pct = (h: number) => `${((h / 24) * 100).toFixed(2)}%`;

function Legend() {
  return (
    <span className="flex flex-wrap items-center gap-3 text-[11px] text-muted">
      <span className="flex items-center gap-1.5">
        <span className="h-2.5 w-2.5 rounded-[3px] bg-focus/70" />
        Schedule
      </span>
      <span className="flex items-center gap-1.5">
        <span className="h-2.5 w-2.5 rounded-[3px] bg-focus-soft" />
        Focus first until goal met
      </span>
      <span className="flex items-center gap-1.5">
        <span className="h-3 w-0.5 bg-distraction" />
        Now
      </span>
    </span>
  );
}

/** Your week: when schedules and Focus first block, Monday to Sunday, with a line at now. */
export function WeekStrip({ week, today, nowHours }: { week: WeekRow[]; today: number; nowHours: number }) {
  const phone = usePhoneLayout();
  return (
    <Card compact={phone} title={phone ? "This week" : "Your week"} action={!phone && <Legend />}>
      <div className="flex flex-col gap-1.5">
        {week.map((d, i) => (
          <div key={d.label} className="grid grid-cols-[40px_minmax(0,1fr)] items-center gap-2.5">
            <span aria-hidden="true" className={cx("text-xs", i === today ? "font-semibold text-ink" : "text-muted")}>{d.label}</span>
            <div role="img" aria-label={bandText(d)} className={cx("relative rounded-md bg-sunken", phone ? "h-3" : "h-[18px]")}>
              {d.bands.map((b, j) => (
                <span
                  key={j}
                  className={cx("absolute inset-y-0 rounded-md", b.kind === "schedule" ? "bg-focus/70" : "bg-focus-soft")}
                  style={{ left: pct(b.start), width: pct(b.end - b.start) }}
                />
              ))}
              {i === today && <span className="absolute -inset-y-[3px] w-0.5 bg-distraction" style={{ left: pct(nowHours) }} />}
            </div>
          </div>
        ))}
        <div className="grid grid-cols-[40px_minmax(0,1fr)] gap-2.5 text-[10px] text-muted" aria-hidden="true">
          <span />
          <span className="flex justify-between">
            <span>00</span>
            <span>06</span>
            <span>12</span>
            <span>18</span>
            <span>24</span>
          </span>
        </div>
        {phone && (
          <div className="mt-1.5">
            <Legend />
          </div>
        )}
      </div>
    </Card>
  );
}
