import type { DayTotal } from "../../lib/types";
import { fmtDuration } from "../../lib/format";
import { weekdayAverages, weekendDiff } from "../../lib/insights";
import { Card } from "../ui";
import { barPx } from "./shared";

const NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const H = 88;

/** Your average day for each day of the week; weekends in a darker shade. */
export function WeekdaysCard({ days, weekdayAvg, weekendAvg }: { days: DayTotal[]; weekdayAvg: number; weekendAvg: number }) {
  const avg = weekdayAverages(days);
  const max = Math.max(0, ...avg);
  const diff = weekendDiff(weekdayAvg, weekendAvg);
  // One day tells nothing about the week.
  const enough = days.length >= 2 && max > 0;
  return (
    <Card title="Weekdays and weekends" action={enough && diff && <span className="text-xs text-ok-ink">{diff}</span>}>
      {!enough ? (
        <p className="py-10 text-center text-sm text-muted">Choose 7 days or more to compare days of the week.</p>
      ) : (
        <div
          role="img"
          aria-label={`Average day by weekday: ${NAMES.map((n, i) => `${n} ${fmtDuration(avg[i])}`).join(", ")}`}
          className="flex items-end gap-3"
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
      )}
    </Card>
  );
}
