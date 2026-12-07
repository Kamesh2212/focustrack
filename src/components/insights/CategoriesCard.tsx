import type { CategoryUsage } from "../../lib/types";
import { fmtDuration } from "../../lib/format";
import { Card } from "../ui";

function colorOf(kind: string): string {
  return kind === "productive" ? "var(--ft-focus)" : kind === "distracting" ? "var(--ft-distraction)" : "var(--ft-neutral)";
}

/** Each category with its time and a bar scaled to the largest. */
export function CategoriesCard({ categories }: { categories: CategoryUsage[] }) {
  const shown = categories.filter((c) => c.secs > 0);
  const max = Math.max(1, ...shown.map((c) => c.secs));
  return (
    <Card className="min-[900px]:col-span-4" title="Categories">
      {shown.length === 0 ? (
        <p className="py-16 text-center text-sm text-muted">No activity in this period.</p>
      ) : (
        <ul className="space-y-3.5">
          {shown.map((c) => (
            <li key={c.name}>
              <div className="flex items-baseline justify-between gap-3 text-[13px]">
                <span className="min-w-0 truncate">{c.name}</span>
                <span className="tabular shrink-0 text-xs text-muted">{fmtDuration(c.secs)}</span>
              </div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-line">
                <div className="h-full rounded-full" style={{ width: `${Math.max(1.5, (c.secs / max) * 100)}%`, background: colorOf(c.kind) }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
