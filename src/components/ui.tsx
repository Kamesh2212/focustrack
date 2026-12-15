import type { ReactNode } from "react";
import { useContext, useEffect, useId, useRef } from "react";
import { ChevronLeft, X, type LucideIcon } from "lucide-react";
import { cx } from "../lib/cx";
import { PageContext, usePhoneLayout } from "../lib/nav";

export { cx };
export * from "./controls";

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
    <div role="alert" className="mb-4 break-words rounded-2xl bg-distraction-soft px-4 py-3 text-sm text-distraction-ink">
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
  const cls = cx("mb-4 flex w-full flex-wrap items-center gap-x-3 gap-y-2 py-3 text-left text-[13px]", usePhoneLayout() ? "min-h-11 rounded-[18px] px-3.5 [overflow-wrap:anywhere]" : "rounded-[14px] px-4", BANNER_TONE[tone]);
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
export function Dialog({
  title,
  onClose,
  children,
  width = "max-w-[640px]",
  full,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  width?: string;
  /** Phones: a full-height form. A tap outside doesn't close it, so typed input isn't lost. */
  full?: boolean;
}) {
  const phone = useContext(PageContext)?.phone ?? false;
  const titleId = useId();
  const box = useRef<HTMLElement>(null);
  const tall = phone && full;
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
      onMouseDown={tall ? undefined : onClose}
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
          "flex w-full flex-col shadow-2xl",
          tall ? "h-full bg-canvas" : "bg-surface",
          phone
            ? "max-h-full gap-3.5 overflow-y-auto rounded-t-[28px] px-4 pb-[calc(1.5rem+var(--ft-inset-bottom,env(safe-area-inset-bottom)))] pt-3 [&>*]:shrink-0"
            : "gap-[22px] rounded-3xl border border-line-strong p-8",
          width,
        )}
      >
        {tall ? (
          <div className="flex items-center gap-3">
            <button
              type="button"
              data-close
              onClick={onClose}
              aria-label="Back"
              className="-ml-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] text-muted hover:text-ink"
            >
              <ChevronLeft size={20} />
            </button>
            <h1 id={titleId} className="min-w-0 flex-1 break-words font-display text-xl font-semibold">
              {title}
            </h1>
          </div>
        ) : (
          <>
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
          </>
        )}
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

/** A part of a form: a small muted label over its controls. `card` boxes it in, for phones. */
export function FormSection({ label, card, children }: { label: string; card?: boolean; children: ReactNode }) {
  return (
    <div className={cx("min-w-0", card && "rounded-3xl bg-surface p-4")}>
      <p className={cx("text-muted", card ? "mb-3 text-[13px] font-semibold" : "mb-2 text-xs")}>{label}</p>
      {children}
    </div>
  );
}

/** Text fields and dropdowns in the design's style. */
export const FIELD = "h-10 rounded-[10px] border border-line-strong bg-sunken px-3 text-sm text-ink";
