import { fmtDuration } from "../../lib/format";
import { combinedSecs, splitByKind } from "../../lib/devices";
import type { DeviceTotal } from "../../lib/types";
import { cx } from "../ui";

const BIG = "tabular mt-1 font-display text-[28px] font-semibold leading-tight";

/** Combined and unique time, and how it splits between devices. */
export function DeviceTotals({
  devices,
  uniqueSecs,
  colorOf,
  className,
}: {
  devices: DeviceTotal[];
  uniqueSecs: number;
  colorOf: (id: string) => string;
  className?: string;
}) {
  const combined = combinedSecs(devices);
  const { computers, phones } = splitByKind(devices);
  const used = devices.filter((d) => d.activeSecs > 0);
  return (
    <section aria-label="Totals" className={cx("flex min-w-0 flex-col gap-3.5 rounded-3xl border border-line bg-surface p-[22px]", className)}>
      <div>
        <div className="text-xs text-muted">Combined</div>
        <p className={BIG}>{fmtDuration(combined)}</p>
        <div className="text-xs text-muted">every device added up</div>
      </div>
      <div className="border-t border-line pt-3.5">
        <div className="text-xs text-muted">Unique</div>
        <p className={BIG}>{fmtDuration(uniqueSecs)}</p>
        <div className="text-xs text-muted">time on two devices at once counted once</div>
      </div>
      {used.length > 0 ? (
        <div className="flex h-3 gap-0.5 overflow-hidden rounded-md" role="img" aria-label={used.map((d) => `${d.name} ${fmtDuration(d.activeSecs)}`).join(", ")}>
          {used.map((d) => (
            <span key={d.id} title={`${d.name}: ${fmtDuration(d.activeSecs)}`} style={{ flex: d.activeSecs, background: colorOf(d.id) }} />
          ))}
        </div>
      ) : (
        <p className="text-xs text-muted">No activity</p>
      )}
      {combined > 0 && (
        <p className="tabular text-xs text-muted">
          Computers {fmtDuration(computers)}
          {phones > 0 && ` · phones ${fmtDuration(phones)}`}
        </p>
      )}
    </section>
  );
}
