import { fmtDuration, pctChange } from "../../lib/format";
import { openPage } from "../../lib/nav";
import type { Dashboard, FocusOverview, LimitStatus } from "../../lib/types";
import { Button, Card, Meter, Stat, cx } from "../ui";
import { hasSeveral } from "../Devices";

/** Screen, active and idle time, and sessions. */
export function OverviewWidget({ d }: { d: Dashboard }) {
  const change = pctChange(d.activeSecs, d.prevDayActiveSecs);
  const mostUsed = d.topApps[0];
  return (
    <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
      <Stat
        label="Screen time"
        value={fmtDuration(d.screenSecs)}
        hint={
          change === null
            ? "No data for yesterday"
            : change === 0
              ? "Same as yesterday"
              : `${change > 0 ? "▲" : "▼"} ${Math.abs(change)}% ${change > 0 ? "more" : "less"} than yesterday`
        }
        tone={change === null ? "default" : change > 0 ? "bad" : "good"}
      />
      <Stat
        label="Active time"
        value={fmtDuration(d.activeSecs)}
        hint={
          hasSeveral(d.devices) && d.uniqueActiveSecs < d.activeSecs
            ? `Unique ${fmtDuration(d.uniqueActiveSecs)} (overlaps counted once)`
            : `Daily average ${fmtDuration(d.dailyAvgSecs)}`
        }
      />
      <Stat label="Idle time" value={fmtDuration(d.idleSecs)} hint={d.screenSecs ? `${Math.round((d.idleSecs / d.screenSecs) * 100)}% of screen time` : "—"} />
      <Stat label="Sessions" value={d.sessionCount} hint={mostUsed ? `Most used: ${mostUsed.name}` : "No apps yet"} />
    </div>
  );
}

/** The running session, or today's focus time and buttons to start one. */
export function FocusWidget({ focus }: { focus: FocusOverview | null }) {
  const f = focus?.active;
  return (
    <Card title="Focus session">
      {f ? (
        <div className="text-sm">
          <div className="font-medium">
            {f.phase === "focus" ? (f.mode === "study" ? "Studying" : "Focusing") : "On a break"}: {f.subject || f.label}
          </div>
          {f.goalText && <div className="text-slate-600 dark:text-slate-300">Goal: {f.goalText}</div>}
          <div className="mt-1 text-slate-500">
            {f.blocking ? `${f.profileName} is blocking distractions` : "Nothing blocked"} · ends {f.planEndsAt.slice(11, 16)}
          </div>
          <div className="mt-3 flex gap-2">
            <Button onClick={() => openPage(f.mode === "study" ? "study" : "focus")}>Open</Button>
          </div>
        </div>
      ) : (
        <div className="text-sm">
          <p className="text-slate-500">
            {fmtDuration(focus?.todaySecs ?? 0)} focused today · {focus?.todaySessions ?? 0} rounds completed
            {(focus?.streakDays ?? 0) > 1 ? ` · ${focus?.streakDays}-day streak` : ""}
          </p>
          <div className="mt-3 flex gap-2">
            <Button variant="primary" onClick={() => openPage("focus")}>
              Start focusing
            </Button>
            <Button onClick={() => openPage("study")}>Study</Button>
          </div>
        </div>
      )}
    </Card>
  );
}

/** Productive, distracting and neutral time. */
export function ProductivityWidget({ d }: { d: Dashboard }) {
  const productivePct = d.activeSecs ? Math.round((d.productiveSecs / d.activeSecs) * 100) : 0;
  return (
    <Card title="Productivity" action={<span className="tabular text-xs text-slate-500">{productivePct}% productive</span>}>
      <div className="flex h-3 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
        <div className="bg-emerald-500" style={{ width: `${productivePct}%` }} />
        <div className="bg-rose-500" style={{ width: `${d.activeSecs ? (d.distractingSecs / d.activeSecs) * 100 : 0}%` }} />
      </div>
      <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm">
        <span>
          <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-emerald-500" />
          Productive {fmtDuration(d.productiveSecs)}
        </span>
        <span>
          <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-rose-500" />
          Distracting {fmtDuration(d.distractingSecs)}
        </span>
        <span className="text-slate-500">Neutral {fmtDuration(Math.max(0, d.activeSecs - d.productiveSecs - d.distractingSecs))}</span>
      </div>
    </Card>
  );
}

/** How much of each enabled limit is used. */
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
