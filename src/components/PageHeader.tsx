import { useContext, type ReactNode } from "react";
import { ChevronLeft } from "lucide-react";
import { PageContext, isSubpage, openPage, placeOf, type PageId, type Place } from "../lib/nav";
import { cx } from "./ui";

/**
 * The only page title: every page starts with one. On phones it also carries the
 * tabs of the current place, under the title.
 */
export function PageHeader({
  title,
  eyebrow,
  subtitle,
  actions,
  controls,
  back,
  phoneOnly,
  className = "mb-6",
  rowClassName = "items-end gap-4",
  titleClassName,
}: {
  title: string;
  /** A muted line over the title, such as the date. */
  eyebrow?: ReactNode;
  subtitle?: ReactNode;
  /** Small things beside the title. */
  actions?: ReactNode;
  /** Wider tools, such as filters: beside the title, but under the tabs on phones. */
  controls?: ReactNode;
  /** A back button before the title, for pages without a tab. */
  back?: { label: string; onClick: () => void };
  /** For pages whose tab is their title on desktop. */
  phoneOnly?: boolean;
  /** The space around the header. */
  className?: string;
  /** How the title and what's beside it line up. */
  rowClassName?: string;
  /** How much of the row the title takes. */
  titleClassName?: string;
}) {
  const shell = useContext(PageContext);
  const phone = shell?.phone ?? false;
  if (phoneOnly && !phone) return null;

  const heading = (
    <>
      {back && (
        <button
          type="button"
          aria-label={back.label}
          onClick={back.onClick}
          className={cx("inline-flex items-center justify-center rounded-xl border border-line-strong text-ink hover:bg-sunken", phone ? "h-11 w-11" : "h-10 w-10")}
        >
          <ChevronLeft size={18} />
        </button>
      )}
      <div className={phone ? "min-w-0 flex-1" : titleClassName}>
        {eyebrow && <p className={cx("text-muted", phone ? "text-xs" : "text-[13px]")}>{eyebrow}</p>}
        <h1 className={cx("font-display font-semibold tracking-tight", phone ? "text-2xl" : back ? "text-[26px]" : "text-3xl", !phone && !!eyebrow && "mt-1")}>
          {title}
        </h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </div>
      {actions}
    </>
  );

  if (!phone || !shell) {
    return (
      <header className={cx("flex flex-wrap justify-between", rowClassName, className)}>
        {heading}
        {controls}
      </header>
    );
  }
  return (
    <div className={cx("flex flex-col gap-3", className)}>
      <header className="flex min-h-12 flex-wrap items-center gap-3">{heading}</header>
      {!isSubpage(shell.page) && <PlaceTabs place={placeOf(shell.page)} page={shell.page} onPick={openPage} phone />}
      {controls && <div className={cx("flex flex-wrap", rowClassName)}>{controls}</div>}
    </div>
  );
}

/** The pages of the current place: underlined tabs on desktop, pills on phones. */
export function PlaceTabs({ place, page, onPick, phone }: { place: Place; page: PageId; onPick: (id: PageId) => void; phone?: boolean }) {
  if (place.tabs.length < 2) return null;
  return (
    <nav
      aria-label={`${place.label} pages`}
      className={cx("flex overflow-x-auto overflow-y-hidden", phone ? "gap-1 rounded-2xl bg-surface p-1" : "mb-6 gap-6 border-b border-line")}
    >
      {place.tabs.map((t) => {
        const on = page === t.id;
        return (
          <button
            key={t.id}
            type="button"
            aria-current={on ? "page" : undefined}
            onClick={() => onPick(t.id)}
            className={cx(
              "whitespace-nowrap transition-colors",
              phone
                ? cx("h-11 flex-auto rounded-xl px-2 text-[13px]", on ? "bg-focus-soft font-semibold text-focus-ink" : "text-muted")
                : cx("-mb-px border-b-2 px-0.5 py-2 text-sm", on ? "border-focus font-semibold text-ink" : "border-transparent text-muted hover:text-ink"),
            )}
          >
            {t.label}
          </button>
        );
      })}
    </nav>
  );
}
