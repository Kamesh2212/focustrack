import { twoHourly } from "../../lib/insights";
import { usePhoneLayout } from "../../lib/nav";
import { Card, cx } from "../ui";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** Seven rows (Mon to Sun) by 24 hours (two-hour cells on phones); the more time, the stronger the colour. */
export function HeatmapCard({ grid, peakHour }: { grid: number[][]; peakHour: number | null }) {
  const phone = usePhoneLayout();
  const cells = grid.slice(0, 7).map((row) => (phone ? twoHourly(row) : row.slice(0, 24)));
  const max = Math.max(0, ...cells.flat());
  const busiest = peakHour === null ? null : `busiest around ${String(peakHour).padStart(2, "0")}:00`;
  return (
    <Card
      compact={phone}
      className="min-[900px]:col-span-8"
      title={phone ? "Hours" : "When you're on screen"}
      action={!phone && busiest && <span className="text-xs text-muted">{busiest}</span>}
    >
      {max === 0 ? (
        <p className={cx("text-center text-sm text-muted", phone ? "py-6" : "py-16")}>No activity in this period.</p>
      ) : (
        <>
          <div
            role="img"
            aria-label={`Activity by weekday and hour; stronger colour is busier${busiest ? `, ${busiest}` : ""}`}
            className="grid gap-[3px] text-[10px]"
            style={{ gridTemplateColumns: `32px repeat(${phone ? 12 : 24}, minmax(0, 1fr))` }}
          >
            {cells.map((row, r) => (
              <div key={DAYS[r]} className="contents">
                <span className="self-center text-muted">{DAYS[r]}</span>
                {row.map((v, h) => (
                  <span
                    key={h}
                    className={phone ? "h-3.5 rounded-[3px]" : "h-[22px] rounded"}
                    style={{ background: `color-mix(in srgb, var(--ft-focus) ${Math.round((0.06 + (v / max) * 0.9) * 100)}%, transparent)` }}
                  />
                ))}
              </div>
            ))}
          </div>
          <div className="mt-2 grid text-[10px] text-muted" style={{ gridTemplateColumns: "32px repeat(4, minmax(0, 1fr))" }}>
            <span />
            <span>00</span>
            <span>06</span>
            <span>12</span>
            <span>18</span>
          </div>
          {phone && busiest && <p className="mt-2 text-xs text-muted first-letter:uppercase">{busiest}.</p>}
        </>
      )}
    </Card>
  );
}
