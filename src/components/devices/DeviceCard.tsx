import { fmtDuration } from "../../lib/format";
import { since } from "../../lib/devices";
import { usePhoneLayout } from "../../lib/nav";
import type { DeviceStats } from "../../lib/types";
import { PlatformIcon } from "../Devices";
import { Meter, cx } from "../ui";
import { FOCUS_RING } from "../insights/shared";

/** One device's numbers for the range, with a link to its full report. */
export function DeviceCard({ d, color, share, onReport }: { d: DeviceStats; color: string; share: number; onReport: () => void }) {
  const phone = usePhoneLayout();
  const sub = d.current ? "this device" : d.lastActivity ? `last activity ${since(d.lastActivity)}` : null;
  return (
    <article className={cx("flex min-w-0 flex-col rounded-3xl border border-line bg-surface", phone ? "gap-3 p-4" : "gap-3.5 p-[22px]")} aria-label={d.name}>
      <div className="flex items-center gap-3">
        <span className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-xl bg-canvas" style={{ color }} aria-hidden>
          <PlatformIcon platform={d.platform} size={18} />
        </span>
        <div className="min-w-0 flex-1">
          <p className={cx("font-semibold", phone ? "break-words" : "truncate")}>{d.name}</p>
          {sub && <p className="mt-0.5 text-[11px] text-muted">{sub}</p>}
        </div>
      </div>
      <div>
        <p className="tabular font-display text-[28px] font-semibold leading-tight">{fmtDuration(d.activeSecs)}</p>
        <span className="text-xs text-muted">{d.activeSecs > 0 ? `${fmtDuration(d.dailyAvgSecs)} a day` : "No activity"}</span>
      </div>
      {phone && (
        <div className="flex flex-col gap-1.5">
          <div className="flex justify-between text-[13px]">
            <span>Share</span>
            <span className="tabular text-muted">{share}%</span>
          </div>
          <Meter pct={share} label={`${d.name} share of combined time`} />
        </div>
      )}
      {(d.topCategory || d.topApp) && (
        <div className="flex flex-col gap-1.5 border-t border-line pt-3 text-[13px]">
          {d.topCategory && (
            <span className="truncate">
              <span className="text-muted">Mostly </span>
              {d.topCategory}
            </span>
          )}
          {d.topApp && (
            <span className="truncate">
              <span className="text-muted">Top app </span>
              {d.topApp}
            </span>
          )}
        </div>
      )}
      <button
        type="button"
        onClick={onReport}
        aria-label={`Full report for ${d.name}`}
        className={cx("mt-auto self-start rounded text-xs text-focus-ink hover:underline", phone && "h-11 text-[13px]", FOCUS_RING)}
      >
        Full report
      </button>
    </article>
  );
}
