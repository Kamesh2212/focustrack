import { dayLabel, fmtDuration, weekdayShort } from "../../lib/format";
import { usePhoneLayout } from "../../lib/nav";
import type { StudyData } from "../../lib/types";
import { Card, cx } from "../ui";

/** The last two weeks: tracked time, and time added by hand on top. */
export function TwoWeeks({ d }: { d: StudyData }) {
  const phone = usePhoneLayout();
  const max = Math.max(1800, ...d.days.map((x) => x.trackedSecs + x.manualSecs));
  const key = (cls: string, label: string) => (
    <span className="flex items-center gap-1.5">
      <span className={cx("h-2 w-2 rounded-sm", cls)} aria-hidden />
      {label}
    </span>
  );
  return (
    <Card
      compact={phone}
      title="Last 14 days"
      action={
        <span className="flex gap-2.5 text-[11px] text-muted">
          {key("bg-focus", "Tracked")}
          {key("bg-focus/45", "By hand")}
        </span>
      }
    >
      <ul className={cx("flex h-32 items-end", phone ? "gap-1" : "gap-1.5")} aria-label="Study time per day, last 14 days">
        {d.days.map((x) => (
          <li
            key={x.day}
            className="flex h-full min-w-0 flex-1 flex-col justify-end gap-0.5"
            title={`${dayLabel(x.day)}: ${fmtDuration(x.trackedSecs)} tracked, ${fmtDuration(x.manualSecs)} by hand`}
          >
            <span className="sr-only">
              {dayLabel(x.day)}: {fmtDuration(x.trackedSecs)} tracked, {fmtDuration(x.manualSecs)} by hand
            </span>
            {x.manualSecs > 0 && <div className="rounded bg-focus/45" style={{ height: `${(x.manualSecs / max) * 82}%` }} />}
            {x.trackedSecs > 0 && <div className="rounded bg-focus" style={{ height: `${(x.trackedSecs / max) * 82}%` }} />}
            <div className="mt-1 truncate text-center text-[10px] text-muted" aria-hidden>
              {weekdayShort(x.day).slice(0, 2)}
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-muted">
        Tracked {fmtDuration(d.weekTrackedSecs)} · by hand {fmtDuration(d.weekManualSecs)} this week
      </p>
    </Card>
  );
}
