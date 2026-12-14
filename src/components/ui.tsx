import type { ReactNode } from "react";
import { useContext, useEffect, useId, useRef, useState } from "react";
import { X, type LucideIcon } from "lucide-react";
import { RANGE_LABELS, type RangeKey } from "../lib/format";
import { PageContext } from "../lib/nav";

export function cx(...c: (string | false | null | undefined)[]): string {
  return c.filter(Boolean).join(" ");
}

export function Card({
  title,
  action,
  children,
  className,
  compact,
}: {
  title?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  /** Tighter padding, for phones. */
  compact?: boolean;
}) {
  return (
    <section
      className={cx(
        "min-w-0 rounded-3xl border border-line bg-surface",
        compact ? "p-4" : "p-[22px]",
        className,
      )}
    >
      {(title || action) && (
        <header className={cx("flex items-center justify-between gap-3", compact ? "mb-2" : "mb-4")}>
          {title && <h2 className="font-display text-base font-semibold">{title}</h2>}
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

export function Stat({
  label,
  value,
  hint,
  tone = "default",
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  tone?: "default" | "good" | "bad";
}) {
  return (
    <div className="rounded-3xl border border-line bg-surface p-[22px]">
      <div className="text-xs text-muted">{label}</div>
      <div className="tabular mt-1 font-display text-[26px] font-semibold">{value}</div>
      {hint && (
        <div
          className={cx(
            "mt-1 text-xs",
            tone === "good" && "text-ok-ink",
            tone === "bad" && "text-distraction-ink",
            tone === "default" && "text-muted",
          )}
        >
          {hint}
        </div>
      )}
    </div>
  );
}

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
    <div role="group" aria-label={label} className={full ? "flex gap-1 rounded-xl bg-sunken p-1" : "inline-flex flex-wrap gap-1.5"}>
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
              : cx("rounded-full border", touch ? "h-11 px-3.5 text-[13px]" : "h-8 px-3 text-xs"),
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

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cx(
        "relative inline-flex h-6 w-10 shrink-0 items-center rounded-full transition-colors",
        checked ? "bg-focus" : "bg-line-strong",
      )}
    >
      <span
        className={cx(
          "inline-block h-[18px] w-[18px] rounded-full bg-white shadow-sm transition-transform",
          checked ? "translate-x-[19px]" : "translate-x-[3px]",
        )}
      />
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

export function AppBadge({ name, color, size = 32 }: { name: string; color: string; size?: number }) {
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-lg font-semibold text-white"
      style={{ background: color, width: size, height: size, fontSize: size * 0.42 }}
      aria-hidden
    >
      {name.trim().charAt(0).toUpperCase() || "?"}
    </span>
  );
}

export function Bar({ value, max, color }: { value: number; max: number; color: string }) {
  const pct = max > 0 ? Math.max(1.5, (value / max) * 100) : 0;
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-line">
      <div className="h-full rounded-full" style={{ width: `${pct}%`, background: color }} />
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="py-10 text-center text-sm text-muted">{children}</div>;
}

export function ErrorNote({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <div role="alert" className="mb-4 rounded-2xl bg-distraction-soft px-4 py-3 text-sm text-distraction-ink">
      {error}
    </div>
  );
}

export type Tone = "focus" | "distraction" | "ok";

const METER_FILL: Record<Tone, string> = { focus: "bg-focus", distraction: "bg-distraction", ok: "bg-ok" };

/** A thin progress bar: focus by default, amber when it's about distraction, green when done. */
export function Meter({ pct, tone = "focus", label }: { pct: number; tone?: Tone; label?: string }) {
  const clamped = Math.max(0, Math.min(100, pct));
  return (
    <div
      className="h-[5px] w-full overflow-hidden rounded-full bg-line"
      role={label ? "progressbar" : undefined}
      aria-label={label}
      aria-valuenow={label ? Math.round(clamped) : undefined}
      aria-valuemin={label ? 0 : undefined}
      aria-valuemax={label ? 100 : undefined}
    >
      <div className={cx("h-full rounded-full", METER_FILL[tone])} style={{ width: `${Math.max(2, clamped)}%` }} />
    </div>
  );
}

const BANNER_TONE: Record<Tone, string> = {
  focus: "bg-focus-soft text-focus-ink",
  distraction: "bg-distraction-soft text-distraction-ink",
  ok: "bg-ok-soft text-ok-ink",
};

/** A slim notice across the page; a button when it leads somewhere. */
export function Banner({
  icon: Icon,
  tone = "focus",
  onClick,
  label,
  children,
}: {
  icon: LucideIcon;
  tone?: Tone;
  onClick?: () => void;
  label?: string;
  children: ReactNode;
}) {
  const cls = cx("mb-4 flex w-full flex-wrap items-center gap-x-3 gap-y-2 rounded-[14px] px-4 py-3 text-left text-[13px]", BANNER_TONE[tone]);
  const body = (
    <>
      <Icon size={16} className="shrink-0" aria-hidden />
      {children}
    </>
  );
  return onClick ? (
    <button type="button" onClick={onClick} aria-label={label} className={cx(cls, "hover:brightness-110")}>
      {body}
    </button>
  ) : (
    <div className={cls}>{body}</div>
  );
}

/** A modal dialog, a bottom sheet on phones: Esc or the backdrop closes it, focus returns to where it was. */
export function Dialog({ title, onClose, children, width = "max-w-[640px]" }: { title: string; onClose: () => void; children: ReactNode; width?: string }) {
  const phone = useContext(PageContext)?.phone ?? false;
  const titleId = useId();
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    const first = box.current?.querySelector<HTMLElement>("input, select, textarea, button:not([data-close])");
    first?.focus();
    return () => back?.focus?.();
  }, []);
  return (
    <div
      className={cx(
        "fixed inset-0 z-40 flex justify-center bg-black/55",
        phone ? "items-end pt-[calc(var(--ft-inset-top,env(safe-area-inset-top))+1rem)]" : "items-start overflow-y-auto px-4 py-14",
      )}
      onMouseDown={onClose}
    >
      <section
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.stopPropagation();
            onClose();
          }
        }}
        className={cx(
          "flex w-full flex-col bg-surface shadow-2xl",
          phone
            ? "max-h-full gap-3.5 overflow-y-auto rounded-t-[28px] px-4 pb-[calc(1.5rem+var(--ft-inset-bottom,env(safe-area-inset-bottom)))] pt-3 [&>*]:shrink-0"
            : "gap-[22px] rounded-3xl border border-line-strong p-8",
          width,
        )}
      >
        {phone && <span aria-hidden className="h-1 w-9 self-center rounded-full bg-line-strong" />}
        <div className="flex items-center justify-between gap-4">
          <h1 id={titleId} className={cx("min-w-0 break-words font-display font-semibold", phone ? "text-xl" : "text-2xl")}>
            {title}
          </h1>
          <button
            type="button"
            data-close
            onClick={onClose}
            aria-label="Close"
            className={cx("text-muted hover:text-ink", phone ? "flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] border border-line-strong" : "rounded-lg p-1")}
          >
            <X size={20} />
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}

/** One choice of a radio group, as a card: a title and an optional muted line under it. */
export function OptionCard({
  name,
  checked,
  onChange,
  title,
  children,
}: {
  name: string;
  checked: boolean;
  onChange: () => void;
  title: ReactNode;
  children?: ReactNode;
}) {
  return (
    <label
      className={cx(
        "flex min-w-0 cursor-pointer items-start gap-3 rounded-[14px] border px-3.5 py-3 text-sm transition-colors",
        checked ? "border-focus bg-focus-soft/40" : "border-line-strong hover:bg-sunken",
      )}
    >
      <input type="radio" name={name} checked={checked} onChange={onChange} className="mt-[3px] shrink-0 accent-focus" />
      <span className="min-w-0">
        {title}
        {children && <span className="block text-xs text-muted">{children}</span>}
      </span>
    </label>
  );
}

/** A part of a form: a small muted label over its controls. */
export function FormSection({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="mb-2 text-xs text-muted">{label}</p>
      {children}
    </div>
  );
}

/** Text fields and dropdowns in the design's style. */
export const FIELD = "h-10 rounded-[10px] border border-line-strong bg-sunken px-3 text-sm text-ink";
