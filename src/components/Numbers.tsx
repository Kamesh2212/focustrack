import type { ReactNode } from "react";

/** A few numbers in one row, on phones too. */
export function Numbers({ items }: { items: { label: string; value: ReactNode; hint?: string }[] }) {
  return (
    <div
      className="grid divide-x divide-slate-100 rounded-xl border border-slate-200 bg-white shadow-sm dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900"
      style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
    >
      {items.map((i) => (
        <div key={i.label} className="px-3 py-3.5 sm:px-5" title={i.hint}>
          <div className="truncate text-xs text-slate-500 dark:text-slate-400">{i.label}</div>
          <div className="tabular mt-0.5 text-lg font-semibold sm:text-2xl">{i.value}</div>
          {i.hint && <div className="mt-0.5 hidden text-xs text-slate-500 sm:block">{i.hint}</div>}
        </div>
      ))}
    </div>
  );
}
