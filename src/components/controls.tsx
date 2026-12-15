// Buttons, switches and pickers. Import them from "./ui".
import type { ReactNode } from "react";
import { useState } from "react";
import { RANGE_LABELS, type RangeKey } from "../lib/format";
import { cx } from "../lib/cx";

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  disabled,
  full,
  touch,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  /** What the group picks, for screen readers. */
  label?: string;
  disabled?: boolean;
  /** One full-width track with equal buttons (the sign-in window's mode switch). */
  full?: boolean;
  /** 44px pills, for phones. */
  touch?: boolean;
}) {
  return (
    <div role="group" aria-label={label} className={full ? "flex gap-1 rounded-xl bg-sunken p-1" : cx("inline-flex flex-wrap gap-1.5", touch && "min-w-0 max-w-full")}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          disabled={disabled}
          onClick={() => onChange(o.value)}
          className={cx(
            "whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-60",
            full
              ? "h-[34px] min-w-0 flex-1 rounded-[9px] text-[13px] font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
              : cx("rounded-full border", touch ? "h-11 max-w-full truncate px-3.5 text-[13px]" : "h-8 px-3 text-xs"),
            o.value === value
              ? cx("bg-focus-soft font-semibold text-focus-ink", !full && "border-transparent")
              : cx("text-muted hover:text-ink", !full && "border-line-strong"),
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function RangePicker({
  value,
  onChange,
  keys = ["today", "yesterday", "7d", "30d"],
}: {
  value: RangeKey;
  onChange: (v: RangeKey) => void;
  keys?: RangeKey[];
}) {
  return <Segmented value={value} onChange={onChange} options={keys.map((k) => ({ value: k, label: RANGE_LABELS[k] }))} />;
}

export function DateInput({ value, onChange, max }: { value: string; onChange: (v: string) => void; max?: string }) {
  return (
    <input
      type="date"
      value={value}
      max={max}
      onChange={(e) => e.target.value && onChange(e.target.value)}
      className="h-8 rounded-[10px] border border-line-strong bg-sunken px-2.5 text-sm"
    />
  );
}

export function Toggle({ checked, onChange, label, touch }: { checked: boolean; onChange: (v: boolean) => void; label: string; touch?: boolean }) {
  const track = cx("relative inline-flex shrink-0 items-center rounded-full transition-colors", touch ? "h-8 w-[52px]" : "h-6 w-10", checked ? "bg-focus" : "bg-line-strong");
  const knob = (
    <span
      className={cx(
        "inline-block rounded-full bg-white shadow-sm transition-transform",
        touch ? "h-6 w-6" : "h-[18px] w-[18px]",
        checked ? (touch ? "translate-x-6" : "translate-x-[19px]") : touch ? "translate-x-1" : "translate-x-[3px]",
      )}
    />
  );
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      // Phones: a 44px target around the 32px switch.
      className={touch ? "inline-flex h-11 shrink-0 items-center" : track}
    >
      {touch ? <span className={track}>{knob}</span> : knob}
    </button>
  );
}

export function Button({
  children,
  onClick,
  variant = "secondary",
  disabled,
  title,
  autoFocus,
  size = "md",
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: "primary" | "secondary" | "danger";
  /** sm: 32px (banners), md: 36px, lg: 40px (dialogs), touch: 44px (phones). */
  size?: "sm" | "md" | "lg" | "touch";
  disabled?: boolean;
  title?: string;
  autoFocus?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      autoFocus={autoFocus}
      title={title}
      aria-label={title}
      className={cx(
        "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl border px-3.5 text-[13px] font-medium transition-colors disabled:opacity-50",
        size === "sm" ? "h-8" : size === "lg" ? "h-10" : size === "touch" ? "h-11" : "h-9",
        variant === "primary" && "border-focus bg-focus font-semibold text-on-focus hover:brightness-110",
        variant === "secondary" && "border-line-strong text-ink hover:bg-sunken",
        variant === "danger" && "border-distraction/40 text-distraction-ink hover:bg-distraction-soft",
      )}
    >
      {children}
    </button>
  );
}

/**
 * Two-step button: first click arms it, second click confirms. The confirm button takes focus, so screen
 * readers announce it. `tone="danger"` gives the first button the distraction tone too.
 */
export function ConfirmButton({
  label,
  confirmLabel,
  onConfirm,
  tone = "secondary",
  size,
}: {
  label: string;
  confirmLabel: string;
  onConfirm: () => void;
  tone?: "secondary" | "danger";
  /** "touch" for phones. */
  size?: "touch";
}) {
  const [armed, setArmed] = useState(false);
  return armed ? (
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-2">
      <Button
        variant="danger"
        size={size}
        autoFocus
        onClick={() => {
          setArmed(false);
          onConfirm();
        }}
      >
        {confirmLabel}
      </Button>
      <Button size={size} onClick={() => setArmed(false)}>
        Cancel
      </Button>
    </div>
  ) : (
    <Button variant={tone} size={size} onClick={() => setArmed(true)}>
      {label}
    </Button>
  );
}
