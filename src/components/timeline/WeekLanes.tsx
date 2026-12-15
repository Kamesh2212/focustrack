import type { SessionRow } from "../../lib/types";
import { clock, fmtDuration } from "../../lib/format";
import { axisHours, blockPos, type HourBounds } from "../../lib/timeline";
import { usePhoneLayout } from "../../lib/nav";
import { Card, cx } from "../ui";
import { FOCUS_RING } from "../insights/shared";
import { dayParts, dayTotal } from "./day";

const GRID = "grid grid-cols-[3.25rem_minmax(0,1fr)_3.5rem] items-center gap-3 sm:grid-cols-[110px_minmax(0,1fr)_80px]";

/** Week at a glance: one lane per day, each session a block on a shared hour axis. */
export function WeekLanes({
  days,
  bounds,
  selected,
  onSelect,
}: {
  days: [string, SessionRow[]][];
  bounds: HourBounds;
  selected: string;
  onSelect: (day: string) => void;
}) {
  const phone = usePhoneLayout();
  return (
    <Card compact={phone} className="flex flex-col gap-1">
      <h2 className={phone ? "text-[13px] font-semibold text-muted" : "sr-only"}>{phone ? "Days" : "Week at a glance"}</h2>
      <div className={cx(GRID, "px-2 text-[11px] text-muted")} aria-hidden>
        <span />
        <span className="flex justify-between tabular">
          {axisHours(bounds).map((h, i) => (
            <span key={i}>{String(h).padStart(2, "0")}</span>
          ))}
        </span>
        <span />
      </div>
      {days.map(([day, rows]) => {
        const p = dayParts(day);
        const total = fmtDuration(dayTotal(rows));
        const on = day === selected;
        return (
          <button
            key={day}
            type="button"
            aria-pressed={on}
            aria-label={`${p.weekday} ${p.date} ${p.month}, ${total}, ${rows.length} sessions`}
            onClick={() => onSelect(day)}
            className={cx(GRID, "rounded-[10px] px-2 py-1.5 text-left transition-colors", phone && "min-h-11", FOCUS_RING, on ? "bg-focus-soft" : "hover:bg-sunken/60")}
          >
            <span className={cx("text-[13px]", on && "font-semibold text-focus-ink")}>
              {p.short} {p.date}
            </span>
            <span className="relative h-7 rounded-lg bg-sunken">
              {rows.map((r) => {
                const { left, width } = blockPos(r, bounds);
                return (
                  <span
                    key={r.id}
                    aria-hidden
                    title={`${clock(r.start)}–${clock(r.end)} · ${r.appName} · ${fmtDuration(r.secs)}`}
                    className="absolute bottom-1 top-1 rounded-[5px]"
                    style={{ left: `${left}%`, width: `${width}%`, background: r.color }}
                  />
                );
              })}
            </span>
            <span className="tabular text-right text-xs text-muted">{total}</span>
          </button>
        );
      })}
    </Card>
  );
}
