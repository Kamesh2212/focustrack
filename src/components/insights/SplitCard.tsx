import type { Report } from "../../lib/types";
import { fmtDuration } from "../../lib/format";
import { kindTotals, share } from "../../lib/insights";
import { Card } from "../ui";

/** Phones: the period's time by kind, with the productive share. */
export function SplitCard({ r }: { r: Report }) {
  const t = kindTotals(r.productivity);
  const total = t.productive + t.neutral + t.distracting;
  const rows = [
    { name: "Productive", secs: t.productive, color: "var(--ft-focus)" },
    { name: "Neutral", secs: t.neutral, color: "var(--ft-neutral)" },
    { name: "Distracting", secs: t.distracting, color: "var(--ft-distraction)" },
  ];
  return (
    <Card
      compact
      title="How it splits"
      action={total > 0 && <span className="text-xs text-muted">{Math.min(100, share(r.productiveSecs, r.activeSecs))}% productive</span>}
    >
      {total === 0 ? (
        <p className="py-6 text-center text-sm text-muted">No activity in this period.</p>
      ) : (
        <ul className="space-y-3">
          {rows.map((x) => (
            <li key={x.name}>
              <div className="flex items-baseline justify-between gap-3 text-[13px]">
                <span>{x.name}</span>
                <span className="tabular text-xs text-muted">{fmtDuration(x.secs)}</span>
              </div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-line">
                <div className="h-full rounded-full" style={{ width: `${(x.secs / total) * 100}%`, background: x.color }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
