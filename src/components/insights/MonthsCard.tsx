import type { MonthTotal } from "../../lib/types";
import { fmtDuration } from "../../lib/format";
import { usePhoneLayout } from "../../lib/nav";
import { Card, cx } from "../ui";
import { barPx } from "./shared";

const H = 88;

function monthName(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: "short" });
}

/** Your average day in each month. Nothing is shown before there is any usage. */
export function MonthsCard({ months }: { months: MonthTotal[] | null }) {
  const phone = usePhoneLayout();
  if (!months || !months.some((m) => m.activeSecs > 0)) return null;
  const avgs = months.map((m) => (m.activeDays ? m.activeSecs / m.activeDays : 0));
  const max = Math.max(...avgs);
  const first = monthName(months[0].month);
  const last = monthName(months[months.length - 1].month);
  return (
    <Card compact={phone} title="Month by month" action={<span className="text-xs text-muted">average day</span>}>
      <div role="img" aria-label={`Average day per month, ${first} to ${last}`} className={cx("flex items-end", phone ? "gap-2" : "gap-3")}>
        {months.map((m, i) => (
          <div key={m.month} className="flex min-w-0 flex-1 flex-col justify-end gap-1.5" title={`${monthName(m.month)}: ${fmtDuration(avgs[i])} a day`}>
            <div className="flex items-end" style={{ height: H }}>
              <div className="w-full rounded-md" style={{ height: barPx(avgs[i], max, H), background: "var(--ft-neutral)" }} />
            </div>
            <span className="text-center text-[11px] text-muted">{monthName(m.month)}</span>
          </div>
        ))}
      </div>
    </Card>
  );
}
