import { Card } from "../ui";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** Seven rows (Mon to Sun) by 24 hours; the more time, the stronger the colour. */
export function HeatmapCard({ grid, peakHour }: { grid: number[][]; peakHour: number | null }) {
  const max = Math.max(0, ...grid.flat());
  const busiest = peakHour === null ? null : `busiest around ${String(peakHour).padStart(2, "0")}:00`;
  return (
    <Card
      className="min-[900px]:col-span-8"
      title="When you're on screen"
      action={busiest && <span className="text-xs text-muted">{busiest}</span>}
    >
      {max === 0 ? (
        <p className="py-16 text-center text-sm text-muted">No activity in this period.</p>
      ) : (
        <>
          <div
            role="img"
            aria-label={`Activity by weekday and hour; stronger colour is busier${busiest ? `, ${busiest}` : ""}`}
            className="grid gap-[3px] text-[10px]"
            style={{ gridTemplateColumns: "32px repeat(24, minmax(0, 1fr))" }}
          >
            {grid.slice(0, 7).map((row, r) => (
              <div key={DAYS[r]} className="contents">
                <span className="self-center text-muted">{DAYS[r]}</span>
                {row.slice(0, 24).map((v, h) => (
                  <span
                    key={h}
                    className="h-[22px] rounded"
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
        </>
      )}
    </Card>
  );
}
