import { fmtDuration, tsMs } from "../../lib/format";
import { useNow } from "../../lib/hooks";
import { ribbonHours } from "../../lib/today";
import type { Dashboard } from "../../lib/types";
import { Card, cx } from "../ui";

/** What's in use right now, from the tracker. */
function liveText(d: Dashboard, now: number): string | null {
  const l = d.live;
  if (l.state === "paused") return "Tracking paused";
  if (l.state === "idle" || l.state === "locked") return "Away";
  const name = l.domain ?? l.appName;
  if (l.state !== "active" || !name) return null;
  return l.since ? `Using ${name} · ${fmtDuration((now - tsMs(l.since)) / 1000)}` : `Using ${name}`;
}

export function DayCard({ d, focused, studied, wide }: { d: Dashboard | null; focused: { secs: number; note: string }; studied: { secs: number; note: string }; wide: boolean }) {
  const now = useNow(30000);
  const hours = d ? ribbonHours(d.hourly, new Date(now).getHours()) : [];
  const live = d ? liveText(d, now) : null;
  const several = (d?.devices.length ?? 0) > 1;
  const stats = [
    { label: "Screen time", value: d ? fmtDuration(d.screenSecs) : "–", note: several ? "all devices" : "this device" },
    { label: "Active", value: d ? fmtDuration(d.uniqueActiveSecs) : "–", note: d ? `${fmtDuration(d.idleSecs)} idle` : "" },
    { label: "Focused", value: fmtDuration(focused.secs), note: focused.note },
    { label: "Studied", value: fmtDuration(studied.secs), note: studied.note },
  ];
  return (
    <Card
      title="Your day, hour by hour"
      className={wide ? "lg:col-span-12" : "lg:col-span-7"}
      action={
        live && (
          <span className="flex items-center gap-2 text-xs text-muted">
            <span className={cx("h-2 w-2 rounded-full", live.startsWith("Using") ? "bg-ok" : "bg-line-strong")} aria-hidden />
            {live}
          </span>
        )
      }
    >
      <div role="img" aria-label={`Screen time by hour today: ${hours.filter((h) => h.secs > 0).map((h) => `${h.hour}:00 ${fmtDuration(h.secs)}`).join(", ") || "none yet"}`}>
        <div className="flex h-[72px] items-end gap-[3px]">
          {hours.map((h) => (
            <div
              key={h.hour}
              className={cx("flex-1 rounded-[7px]", h.secs > 0 ? "bg-line-strong" : "bg-line")}
              style={{ height: `${Math.max(14, Math.min(100, (h.secs / 3600) * 100))}%` }}
              title={`${String(h.hour).padStart(2, "0")}:00 · ${fmtDuration(h.secs)}`}
            />
          ))}
        </div>
        <div className="mt-2 flex justify-between text-[11px] text-muted" aria-hidden>
          <span>{String(hours[0]?.hour ?? 6).padStart(2, "0")}</span>
          <span>now</span>
        </div>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="rounded-[14px] bg-sunken p-3.5">
            <p className="text-xs text-muted">{s.label}</p>
            <p className="tabular mt-1 font-display text-[22px] font-semibold">{s.value}</p>
            <p className="mt-0.5 text-[11px] text-muted">{s.note}</p>
          </div>
        ))}
      </div>
    </Card>
  );
}
