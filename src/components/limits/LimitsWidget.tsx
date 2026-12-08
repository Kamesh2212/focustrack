import { fmtDuration } from "../../lib/format";
import { openPage } from "../../lib/nav";
import type { LimitStatus } from "../../lib/types";
import { Card, Meter, cx } from "../ui";

/** Today: each enabled limit's use so far, with a link to manage them. */
export function LimitsWidget({ limits, title = "Usage limits" }: { limits: LimitStatus[]; title?: string }) {
  const ls = limits.filter((l) => l.enabled);
  const action = { notify: "Notifies", block: "Blocks", warn_then_block: "Warns, then blocks" } as const;
  return (
    <Card
      title={title}
      action={
        <button type="button" onClick={() => openPage("blocking")} className="text-xs text-focus-ink hover:underline">
          Manage
        </button>
      }
    >
      {ls.length === 0 ? (
        <p className="text-sm text-muted">No limits set.</p>
      ) : (
        <ul className="flex flex-col gap-3.5">
          {ls.map((l) => {
            const allowed = l.dailyLimitSecs + l.extraSecs;
            const pct = allowed ? Math.min(100, (l.usedSecs / allowed) * 100) : 100;
            const over = l.usedSecs >= allowed;
            const warn = over || pct >= l.warnPct;
            const sub = [action[l.action], l.reach === "all" ? "all devices" : null, l.period === "week" ? "weekly" : null].filter(Boolean).join(" · ");
            return (
              <li key={l.id} className="flex flex-col gap-[7px]">
                <div className="flex justify-between gap-2 text-[13px]">
                  <span className="truncate">{l.label || l.name}</span>
                  <span className={cx("tabular shrink-0 text-xs", warn ? "text-distraction-ink" : "text-muted")}>
                    {over ? (l.action === "notify" ? "Reached" : "Blocked") : `${fmtDuration(allowed - l.usedSecs)} left`}
                  </span>
                </div>
                <Meter pct={pct} tone={warn ? "distraction" : "focus"} />
                <span className="text-[11px] text-muted">{sub}</span>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
