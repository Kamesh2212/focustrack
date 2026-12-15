import type { DeviceTotal } from "../../lib/types";
import { today, type RangeKey } from "../../lib/format";
import { deviceChips } from "../../lib/insights";
import { usePhoneLayout } from "../../lib/nav";
import { DevicePicker, hasSeveral } from "../Devices";
import { Segmented, cx } from "../ui";
import { FOCUS_RING } from "./shared";

const KEYS: RangeKey[] = ["today", "yesterday", "7d", "30d", "custom"];
export const RANGE_CHIPS: Record<RangeKey, string> = { today: "Today", yesterday: "Yesterday", "7d": "7 days", "30d": "30 days", custom: "Custom…" };

const FIELD = cx("h-8 rounded-full border border-line-strong bg-surface px-3 text-xs text-ink", FOCUS_RING);

/** The two dates of a custom range. */
export function CustomDates({ custom, onCustom, className }: { custom: { from: string; to: string }; onCustom: (c: { from: string; to: string }) => void; className?: string }) {
  const field = cx(FIELD, usePhoneLayout() && "h-11 min-w-0 flex-1");
  return (
    <div className={cx("flex items-center gap-1.5 text-xs text-muted", className)}>
      <input
        type="date"
        aria-label="From"
        value={custom.from}
        max={custom.to}
        onChange={(e) => e.target.value && onCustom({ ...custom, from: e.target.value })}
        className={field}
      />
      to
      <input
        type="date"
        aria-label="To"
        value={custom.to}
        max={today()}
        onChange={(e) => e.target.value && onCustom({ ...custom, to: e.target.value })}
        className={field}
      />
    </div>
  );
}

/** The range chips on their own, for pages that offer only some ranges. */
export function RangeChips({ range, onRange, keys = KEYS }: { range: RangeKey; onRange: (k: RangeKey) => void; keys?: RangeKey[] }) {
  if (usePhoneLayout()) return <Segmented touch label="Range" value={range} onChange={onRange} options={keys.map((k) => ({ value: k, label: RANGE_CHIPS[k] }))} />;
  return (
    <div role="group" aria-label="Range" className="flex flex-wrap gap-1.5">
      {keys.map((k) => (
        <button
          key={k}
          type="button"
          aria-pressed={k === range}
          onClick={() => onRange(k)}
          className={cx(
            "h-8 whitespace-nowrap rounded-full border px-3 text-xs transition-colors",
            FOCUS_RING,
            k === range ? "border-transparent bg-focus-soft font-semibold text-focus-ink" : "border-line-strong text-muted hover:text-ink",
          )}
        >
          {RANGE_CHIPS[k]}
        </button>
      ))}
    </div>
  );
}

/** Range chips, the two dates of a custom range, and the device filter. */
export function InsightsRange({
  range,
  onRange,
  custom,
  onCustom,
  devices,
  device,
  onDevice,
}: {
  range: RangeKey;
  onRange: (k: RangeKey) => void;
  custom: { from: string; to: string };
  onCustom: (c: { from: string; to: string }) => void;
  devices: DeviceTotal[] | undefined;
  device: string;
  onDevice: (d: string) => void;
}) {
  const phone = usePhoneLayout();
  const chips = phone && devices && hasSeveral(devices) ? deviceChips(devices) : null;
  return (
    <div className="flex min-w-0 max-w-full flex-wrap items-center gap-x-4 gap-y-2">
      <RangeChips range={range} onRange={onRange} />
      {range === "custom" && <CustomDates custom={custom} onCustom={onCustom} className={cx(phone && "w-full")} />}
      {chips && (
        <Segmented touch label="Device" value={chips.some((c) => c.value === device) ? device : "all"} onChange={onDevice} options={chips} />
      )}
      {!phone && hasSeveral(devices) && devices && (
        <label className="flex items-center gap-2 text-xs text-muted">
          Devices
          <DevicePicker devices={devices} value={device} onChange={onDevice} className={cx(FIELD, "min-w-0")} />
        </label>
      )}
    </div>
  );
}
