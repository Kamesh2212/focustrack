import { AppWindow, Globe, Layers, Pencil, Trash2 } from "lucide-react";
import { api } from "../../lib/api";
import { fmtDuration } from "../../lib/format";
import type { LimitStatus } from "../../lib/types";
import { AppBadge, Button, Toggle, cx } from "../ui";
import { ACTIONS, dayPlanText, memberLabel } from "./limit";

/** One limit in the list: how much is used, and its switches. */
export function LimitRow({ l, onEdit, onChange, onError }: { l: LimitStatus; onEdit: () => void; onChange: () => void; onError: (e: string) => void }) {
  const allowed = l.dailyLimitSecs + l.extraSecs;
  const pct = Math.min(100, (l.usedSecs / allowed) * 100);
  const over = l.usedSecs >= allowed;
  const warn = !over && pct >= l.warnPct;
  const Icon = l.targetType === "app" ? AppWindow : Globe;
  return (
    <li className={cx("flex flex-wrap items-center gap-4 py-4", !l.enabled && "opacity-50")}>
      <AppBadge name={l.label || l.name} color={l.color} />
      <div className="min-w-[200px] flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium">{l.label || l.name}</span>
          {l.members.length > 0 ? <Layers size={13} className="text-indigo-400" /> : <Icon size={13} className="text-slate-400" />}
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            {ACTIONS.find((a) => a.value === l.action)?.short}
          </span>
          {l.scope && (
            <span
              className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300"
              title={`Programs started from ${l.scope} (such as games from this launcher) count toward and are blocked by this limit.`}
            >
              includes games in this launcher
            </span>
          )}
          {l.reach === "all" && (
            <span
              className="rounded-full bg-sky-50 px-2 py-0.5 text-[11px] text-sky-700 dark:bg-sky-950 dark:text-sky-300"
              title="Usage on all your synced devices counts toward this limit."
            >
              all devices
            </span>
          )}
          {l.extraSecs > 0 && (
            <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] text-amber-700 dark:bg-amber-950 dark:text-amber-300">
              +{fmtDuration(l.extraSecs)} today
            </span>
          )}
          {l.period === "week" && (
            <span
              className="rounded-full bg-violet-50 px-2 py-0.5 text-[11px] text-violet-700 dark:bg-violet-950 dark:text-violet-300"
              title="A budget for the whole week, Monday to Sunday."
            >
              weekly
            </span>
          )}
          {l.period === "day" && l.daySecs.some((s) => s !== null) && (
            <span
              className="rounded-full bg-violet-50 px-2 py-0.5 text-[11px] text-violet-700 dark:bg-violet-950 dark:text-violet-300"
              title={`Usually ${fmtDuration(l.baseLimitSecs)}. ${dayPlanText(l)}`}
            >
              varies by day
            </span>
          )}
        </div>
        {l.members.length > 0 && (
          <div className="mt-1 truncate text-xs text-slate-500" title={[l.name, ...l.members.map(memberLabel)].join(", ")}>
            {[l.name, ...l.members.map(memberLabel)].join(" · ")}
          </div>
        )}
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
          <div
            className={cx("h-full rounded-full", over ? "bg-rose-500" : warn ? "bg-amber-500" : "bg-indigo-500")}
            style={{ width: `${Math.max(1.5, pct)}%` }}
          />
        </div>
        <div className="tabular mt-1.5 flex justify-between text-xs text-slate-500">
          <span>
            {fmtDuration(l.usedSecs)} of {fmtDuration(allowed)} {l.period === "week" ? "this week" : "today"}
            {l.othersSecs > 0 && ` · ${fmtDuration(l.othersSecs)} on other devices`}
          </span>
          <span className={cx(over && "font-medium text-rose-600 dark:text-rose-400", warn && "text-amber-600 dark:text-amber-400")}>
            {over ? (l.action === "notify" ? "Limit reached" : "Limit reached · blocked") : `${fmtDuration(allowed - l.usedSecs)} left`}
          </span>
        </div>
      </div>
      <div className="flex items-center gap-1">
        {over && l.action !== "notify" && l.enabled && (
          <Button
            onClick={async () => {
              try {
                await api.overrideLimit(l.id);
                onChange();
              } catch (e) {
                onError(String(e));
              }
            }}
            title="Unblock for 15 more minutes today"
          >
            +15 min
          </Button>
        )}
        <Toggle
          label={`Limit for ${l.name} enabled`}
          checked={l.enabled}
          onChange={async (on) => {
            await api.setLimit({ ...l, enabled: on });
            onChange();
          }}
        />
        <button onClick={onEdit} className="ml-2 rounded p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label={`Edit limit for ${l.name}`}>
          <Pencil size={15} />
        </button>
        <button
          onClick={async () => {
            await api.deleteLimit(l.id);
            onChange();
          }}
          className="rounded p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950"
          aria-label={`Delete limit for ${l.name}`}
        >
          <Trash2 size={15} />
        </button>
      </div>
    </li>
  );
}
