import type { DayTotal } from "../../lib/types";
import { fmtDuration } from "../../lib/format";
import { weekdayAverages, weekendDiff } from "../../lib/insights";
import { usePhoneLayout } from "../../lib/nav";
import { Card, cx } from "../ui";
import { barPx } from "./shared";

const NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const H = 88;

/** Phones: the two averages the desktop shows under "Daily average". */
function Averages({ weekday, weekend }: { weekday: number; weekend: number }) {
  const max = Math.max(1, weekday, weekend);
  return (
    <ul className="mb-4 space-y-3">
      {[
        { name: "Weekdays", secs: weekday, color: "var(--ft-focus)" },
        { name: "Weekends", secs: weekend, color: "var(--ft-neutral)" },
      ].map((x) => (
        <li key={x.name}>
          <div className="flex items-baseline justify-between gap-3 text-[13px]">
            <span>{x.name}</span>
            <span className="tabular text-xs text-muted">{fmtDuration(x.secs)} a day</span>
          </div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-line">
            <div className="h-full rounded-full" style={{ width: `${(x.secs / max) * 100}%`, background: x.color }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Your average day for each day of the week; weekends in a darker shade. */
export function WeekdaysCard({ days, weekdayAvg, weekendAvg }: { days: DayTotal[]; weekdayAvg: number; weekendAvg: number }) {
  const phone = usePhoneLayout();
  const avg = weekdayAverages(days);
  const max = Math.max(0, ...avg);
  const diff = weekendDiff(weekdayAvg, weekendAvg);
  // One day tells nothing about the week.
  const enough = days.length >= 2 && max > 0;
  return (
    <Card compact={phone} title={phone ? "Weekdays vs weekends" : "Weekdays and weekends"} action={enough && diff && <span className="text-xs text-ok-ink">{diff}</span>}>
      {!enough ? (
        <p className={cx("text-center text-sm text-muted", phone ? "py-6" : "py-10")}>Choose 7 days or more to compare days of the week.</p>
      ) : (
        <>
          {phone && <Averages weekday={weekdayAvg} weekend={weekendAvg} />}
          <div
          role="img"
          aria-label={`Average day by weekday: ${NAMES.map((n, i) => `${n} ${fmtDuration(avg[i])}`).join(", ")}`}
          className={cx("flex items-end", phone ? "gap-2" : "gap-3")}
        >
          {avg.map((secs, i) => (
            <div key={NAMES[i]} className="flex min-w-0 flex-1 flex-col justify-end gap-1.5" title={`${NAMES[i]}: ${fmtDuration(secs)}`}>
              <div className="flex items-end" style={{ height: H }}>
                <div className="w-full rounded-md" style={{ height: barPx(secs, max, H), background: i > 4 ? "color-mix(in srgb, var(--ft-focus) 70%, #000)" : "var(--ft-focus)" }} />
              </div>
              <span className="text-center text-[11px] text-muted">{NAMES[i]}</span>
            </div>
          ))}
        </div>
        </>
      )}
    </Card>
  );
}
