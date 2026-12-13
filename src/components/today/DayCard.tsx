import { fmtDuration, tsMs } from "../../lib/format";
import { useNow } from "../../lib/hooks";
import { usePhoneLayout } from "../../lib/nav";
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

type Total = { secs: number; note: string };
type Hours = ReturnType<typeof ribbonHours>;

/** Screen time by hour, as bars. */
function Ribbon({ hours }: { hours: Hours }) {
  return (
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
  );
}

const inUse = (live: string) => live.startsWith("Using");

function LiveDot({ live }: { live: string | null }) {
  return <span className={cx("h-2 w-2 shrink-0 rounded-full", live && inUse(live) ? "bg-ok" : "bg-line-strong")} aria-hidden />;
}

function StatText({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <>
      <p className="text-xs text-muted">{label}</p>
      <p className="tabular mt-1 font-display text-[22px] font-semibold">{value}</p>
      <p className="mt-0.5 text-[11px] text-muted">{note}</p>
    </>
  );
}

/**
 * The day so far: what's in use, the hours and four totals. One card on
 * desktop; on phones, a card each.
 */
export function DayCard({ d, focused, studied, wide }: { d: Dashboard | null; focused: Total; studied: Total; wide: boolean }) {
  const phone = usePhoneLayout();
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

  if (phone) {
    return (
      <>
        <Card>
          <div className="flex items-center gap-3">
            <LiveDot live={live} />
            <div className="min-w-0 flex-1">
              <h2 className="text-sm">Right now</h2>
              <p className="break-words text-xs text-muted">{live ?? "Nothing in use"}</p>
            </div>
            {d && d.live.state !== "paused" && <span className="rounded-full bg-ok-soft px-2.5 py-1.5 text-xs text-ok-ink">Tracking</span>}
          </div>
        </Card>
        <Card title="Your day">
          <Ribbon hours={hours} />
        </Card>
        <div className="grid grid-cols-2 gap-2">
          {stats.map((s) => (
            <Card key={s.label} className="p-4!">
              <StatText {...s} />
            </Card>
          ))}
        </div>
      </>
    );
  }
  return (
    <Card
      title="Your day, hour by hour"
      className={wide ? "lg:col-span-12" : "lg:col-span-7"}
      action={
        live && (
          <span className="flex items-center gap-2 text-xs text-muted">
            <LiveDot live={live} />
            {live}
          </span>
        )
      }
    >
      <Ribbon hours={hours} />
      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="rounded-[14px] bg-sunken p-3.5">
            <StatText {...s} />
          </div>
        ))}
      </div>
    </Card>
  );
}
