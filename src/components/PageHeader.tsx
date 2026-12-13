import type { ReactNode } from "react";
import { ChevronLeft } from "lucide-react";
import { cx } from "./ui";

/** The only page title: every page starts with one. */
export function PageHeader({
  title,
  eyebrow,
  subtitle,
  actions,
  back,
  className = "mb-6",
  rowClassName = "items-end gap-4",
  titleClassName,
}: {
  title: string;
  /** A muted line over the title, such as the date. */
  eyebrow?: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  /** A back button before the title, for pages without a tab. */
  back?: { label: string; onClick: () => void };
  /** The space around the header. */
  className?: string;
  /** How the title and the actions line up. */
  rowClassName?: string;
  /** How much of the row the title takes. */
  titleClassName?: string;
}) {
  return (
    <header className={cx("flex flex-wrap justify-between", rowClassName, className)}>
      {back && (
        <button
          type="button"
          aria-label={back.label}
          onClick={back.onClick}
          className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-line-strong text-ink hover:bg-sunken"
        >
          <ChevronLeft size={18} />
        </button>
      )}
      <div className={titleClassName}>
        {eyebrow && <p className="text-[13px] text-muted">{eyebrow}</p>}
        <h1 className={cx("font-display font-semibold tracking-tight", back ? "text-[26px]" : "text-3xl", !!eyebrow && "mt-1")}>{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </div>
      {actions}
    </header>
  );
}
