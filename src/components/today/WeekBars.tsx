import { api } from "../../lib/api";
import { addDays, fmtDuration, today, weekdayShort } from "../../lib/format";
import { useLoad } from "../../lib/hooks";

/** Active time on each of the last 7 days, today last. */
export function WeekBars() {
  const to = today();
  const { data } = useLoad(() => api.report(addDays(to, -6), to), [to]);
  if (!data) return null;
  const days = Array.from({ length: 7 }, (_, i) => {
    const day = addDays(to, i - 6);
    return { day, secs: data.days.find((d) => d.day === day)?.activeSecs ?? 0 };
  });
  const most = Math.max(1, ...days.map((d) => d.secs));
  return (
    <div role="img" aria-label={`Active time, last 7 days: ${days.map((d) => `${weekdayShort(d.day)} ${fmtDuration(d.secs)}`).join(", ")}`}>
      <div className="flex h-[110px] items-end gap-1.5" aria-hidden>
        {days.map((d) => (
          <div key={d.day} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
            <span className="w-full rounded-md bg-focus" style={{ height: `${Math.max(3, (d.secs / most) * 80)}px` }} />
            <span className="text-[11px] text-muted">{weekdayShort(d.day).charAt(0)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
