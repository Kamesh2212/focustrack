import { CalendarDays, Funnel, MonitorSmartphone } from "lucide-react";
import type { DeviceTotal } from "../../lib/types";
import type { RangeKey } from "../../lib/format";
import { deviceChips } from "../../lib/insights";
import { hasSeveral } from "../Devices";
import { DropdownChip } from "../DropdownChip";
import { CustomDates, RANGE_CHIPS } from "./InsightsRange";

const ICON = 15;

/** The phone's period chip: the same ranges as the desktop chips; Custom… shows its dates under the row. */
export function RangeChip({ range, onRange, keys }: { range: RangeKey; onRange: (k: RangeKey) => void; keys?: RangeKey[] }) {
  const options = (keys ?? (Object.keys(RANGE_CHIPS) as RangeKey[])).map((k) => ({ value: k, label: RANGE_CHIPS[k] }));
  return (
    <DropdownChip
      label="Period"
      text={RANGE_CHIPS[range]}
      icon={<CalendarDays size={ICON} />}
      options={options}
      value={range}
      onChange={onRange}
    />
  );
}

/** The phone's device chip, with the options of the old chip row; nothing until a second device exists. */
export function DeviceChip({ devices, device, onDevice }: { devices: DeviceTotal[] | undefined; device: string; onDevice: (d: string) => void }) {
  if (!devices || !hasSeveral(devices)) return null;
  const options = deviceChips(devices);
  const shown = options.find((o) => o.value === device) ?? options[0];
  return (
    <DropdownChip label="Devices" text={shown.label} icon={<MonitorSmartphone size={ICON} />} options={options} value={shown.value} onChange={onDevice} align="end" shrinks />
  );
}

/** A phone chip for a page's own "show" filter: All/Apps/Sites, Apps/Websites. */
export function ShowChip<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  const shown = options.find((o) => o.value === value) ?? options[0];
  return <DropdownChip label={label} text={shown.label} icon={<Funnel size={ICON} />} options={options} value={value} onChange={onChange} align="end" />;
}

/** The dates a "Custom…" period asks for, under the chip row; nothing for other periods. */
export function CustomRow({ range, custom, onCustom }: { range: RangeKey; custom: { from: string; to: string }; onCustom: (c: { from: string; to: string }) => void }) {
  return range === "custom" ? <CustomDates custom={custom} onCustom={onCustom} className="w-full" /> : null;
}
