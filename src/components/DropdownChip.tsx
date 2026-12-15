import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown } from "lucide-react";
import { useBackToClose } from "../lib/hooks";
import { cx } from "./ui";
import { FOCUS_RING } from "./insights/shared";

export type ChipOption<T extends string> = { value: T; label: string };

/** Whether a tap landed outside `root`, so the menu inside it should close. */
export function isOutside(root: { contains(node: never): boolean } | null, target: unknown): boolean {
  return !!root && !root.contains(target as never);
}

/** The options of a chip's menu; the chosen one has a check. */
export function ChipMenu<T extends string>({
  label,
  options,
  value,
  onPick,
  align = "start",
}: {
  label: string;
  options: ChipOption<T>[];
  value: T;
  onPick: (v: T) => void;
  align?: "start" | "end";
}) {
  return (
    <div
      role="menu"
      aria-label={label}
      className={cx(
        "absolute top-full z-30 mt-1 flex min-w-[11rem] max-w-[calc(100vw-1.5rem)] flex-col overflow-hidden rounded-2xl border border-line-strong bg-surface py-1 shadow-lg",
        align === "end" ? "right-0" : "left-0",
      )}
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="menuitemradio"
          aria-checked={o.value === value}
          onClick={() => onPick(o.value)}
          className={cx("flex min-h-11 items-center gap-2 px-3.5 text-left text-[13px] text-ink hover:bg-sunken", FOCUS_RING)}
        >
          <span className="min-w-0 flex-1 truncate">{o.label}</span>
          {o.value === value && <Check size={15} className="shrink-0 text-focus-ink" aria-hidden />}
        </button>
      ))}
    </div>
  );
}

/**
 * A filter as a small chip (32px to look at, 44px to tap) that opens a menu under it. Android Back,
 * a tap elsewhere, and choosing an option all close it.
 */
export function DropdownChip<T extends string>({
  label,
  text,
  icon,
  options,
  value,
  onChange,
  align,
  shrinks,
}: {
  /** What the chip filters, for screen readers: "Period". */
  label: string;
  /** What the chip shows: the chosen option. */
  text: string;
  icon: ReactNode;
  options: ChipOption<T>[];
  value: T;
  onChange: (v: T) => void;
  /** Which edge of the chip the menu lines up with. */
  align?: "start" | "end";
  /** Lets the chip give up width to its neighbours (the one with the long text); the others keep their text whole. */
  shrinks?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const screen = useBackToClose(() => setOpen(false));

  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => isOutside(root.current, e.target) && screen.back();
    const key = (e: KeyboardEvent) => e.key === "Escape" && screen.back();
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", key);
    };
  }, [open, screen]);

  const toggle = () => {
    if (open) return screen.back();
    screen.show();
    setOpen(true);
  };
  const pick = (v: T) => {
    onChange(v);
    screen.back();
  };

  return (
    <div ref={root} className={cx("relative min-w-0 flex-auto", !shrinks && "shrink-0")}>
      <button
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={toggle}
        className={cx("flex h-11 w-full min-w-0 items-center", FOCUS_RING)}
      >
        <span
          className={cx(
            "flex h-8 w-full min-w-0 items-center gap-1.5 rounded-full border px-2 text-xs transition-colors",
            open ? "border-transparent bg-focus-soft font-semibold text-focus-ink" : "border-line-strong text-ink",
          )}
        >
          <span className="shrink-0" aria-hidden>
            {icon}
          </span>
          <span className="min-w-0 flex-1 truncate text-left">{text}</span>
          <ChevronDown size={14} className={cx("shrink-0", open && "rotate-180")} aria-hidden />
        </span>
      </button>
      {open && <ChipMenu label={label} options={options} value={value} onPick={pick} align={align} />}
    </div>
  );
}
