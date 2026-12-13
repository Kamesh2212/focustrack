import { usePhoneLayout } from "../../lib/nav";
import { FIELD, cx } from "../ui";

export const LABEL = "flex flex-col gap-1.5 text-xs text-muted";

export function NumberField({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (n: number) => void }) {
  const phone = usePhoneLayout();
  return (
    <label className={cx(LABEL, !phone && "w-[120px]")}>
      {label}
      <input type="number" min={min} max={max} value={value} onChange={(e) => onChange(Math.max(min, Math.min(max, Math.round(Number(e.target.value)) || min)))} className={cx(FIELD, phone && "min-h-12 w-full")} />
    </label>
  );
}
