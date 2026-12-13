import { cx } from "../ui";

/** A pickable card: a plan or a blocking profile. */
export function Tile({ on, title, desc, onClick }: { on: boolean; title: string; desc: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cx(
        "flex min-w-0 flex-col items-start gap-1 rounded-2xl border p-3.5 text-left transition-colors",
        on ? "border-focus bg-focus-soft" : "border-line-strong hover:bg-sunken",
      )}
    >
      <span className="text-sm font-semibold">{title}</span>
      <span className="text-xs text-muted">{desc}</span>
    </button>
  );
}
