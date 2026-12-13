import { useState } from "react";
import { api } from "../../lib/api";
import { fmtDuration } from "../../lib/format";
import { openPage, usePhoneLayout } from "../../lib/nav";
import type { LimitStatus } from "../../lib/types";
import { Button, Card, ErrorNote, Meter, cx } from "../ui";

/** Today: each enabled limit's use so far, with a link to manage them. Phones can also add 15 minutes here. */
export function LimitsWidget({ limits, title = "Usage limits", onChange }: { limits: LimitStatus[]; title?: string; onChange?: () => void }) {
  const phone = usePhoneLayout();
  const [error, setError] = useState<string | null>(null);
  const ls = limits.filter((l) => l.enabled);
  const action = { notify: "Notifies", block: "Blocks", warn_then_block: "Warns, then blocks" } as const;
  const extend = async (id: number) => {
    setError(null);
    try {
      await api.overrideLimit(id);
      onChange?.();
    } catch (e) {
      setError(String(e).replace(/^Error: /, ""));
    }
  };
  return (
    <Card
      title={title}
      action={
        <button type="button" onClick={() => openPage("blocking")} className="text-xs text-focus-ink hover:underline">
          {phone ? "Guardrails" : "Manage"}
        </button>
      }
    >
      <ErrorNote error={error} />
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
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-muted">{sub}</span>
                  {phone && over && l.action !== "notify" && (
                    <div className="shrink-0 [&>button]:h-11">
                      <Button onClick={() => extend(l.id)} title={`15 more minutes for ${l.label || l.name} today`}>
                        +15 min
                      </Button>
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
