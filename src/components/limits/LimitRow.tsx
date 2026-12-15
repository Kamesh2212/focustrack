import { Pencil } from "lucide-react";
import { api } from "../../lib/api";
import { fmtDuration } from "../../lib/format";
import { usePhoneLayout } from "../../lib/nav";
import type { LimitStatus } from "../../lib/types";
import { usePhraseGate } from "../PhraseConfirm";
import { Button, ConfirmButton, Toggle, cx } from "../ui";
import { ACTIONS, dayPlanText, memberLabel } from "./limit";

const TAG = "whitespace-nowrap rounded-full bg-line px-2 py-0.5 text-[11px] text-muted";

/** One limit in the list: how much is used, and its switches. */
export function LimitRow({ l, onEdit, onChange, onError }: { l: LimitStatus; onEdit: () => void; onChange: () => void; onError: (e: string) => void }) {
  const phone = usePhoneLayout();
  const allowed = l.dailyLimitSecs + l.extraSecs;
  const pct = allowed > 0 ? Math.min(100, (l.usedSecs / allowed) * 100) : 100;
  const over = l.usedSecs >= allowed;
  const warn = over || pct >= l.warnPct;
  const name = l.label || l.name;
  const varies = l.period === "day" && l.daySecs.some((s) => s !== null);
  const when = l.period === "week" ? "this week" : "today";
  const sub = [
    l.members.length > 0 ? [l.name, ...l.members.map(memberLabel)].join(", ") : varies ? dayPlanText(l) : l.scope ? `Includes programs started from ${l.scope}` : null,
    `${fmtDuration(l.usedSecs)} of ${fmtDuration(allowed)} ${when}`,
    l.othersSecs > 0 ? `${fmtDuration(l.othersSecs)} on other devices` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const gate = usePhraseGate();
  const run = (action: (phrase?: string) => Promise<unknown>) => gate.run(action, onChange, onError);

  const tags = (
    <span className="flex flex-wrap items-center gap-2">
      <span className="font-medium text-ink">{name}</span>
      <span className={TAG}>{ACTIONS.find((a) => a.value === l.action)?.short}</span>
      <span className={TAG} title={l.reach === "all" ? "Usage on all your synced devices counts toward this limit." : undefined}>
        {l.reach === "all" ? "all devices" : "this device"}
      </span>
      {l.period === "week" && (
        <span className={TAG} title="A budget for the whole week, Monday to Sunday.">
          weekly
        </span>
      )}
      {varies && (
        <span className={TAG} title={`Usually ${fmtDuration(l.baseLimitSecs)}. ${dayPlanText(l)}`}>
          varies by day
        </span>
      )}
      {l.extraSecs > 0 && <span className={cx(TAG, "bg-distraction-soft text-distraction-ink")}>+{fmtDuration(l.extraSecs)} today</span>}
      {l.scope && (
        <span className={TAG} title={`Programs started from ${l.scope} (such as games from this launcher) count toward and are blocked by this limit.`}>
          includes games in this launcher
        </span>
      )}
    </span>
  );
  const bar = (
    <span className="block h-1.5 overflow-hidden rounded-full bg-line">
      <span className={cx("block h-full rounded-full", warn ? "bg-distraction" : "bg-focus")} style={{ width: `${Math.max(1.5, pct)}%` }} />
    </span>
  );
  const left = over ? "Reached" : `${fmtDuration(allowed - l.usedSecs)} left`;
  const size = phone ? "touch" : undefined;
  const extend = over && l.action !== "notify" && l.enabled && (
    <Button size={size} onClick={() => run(() => api.overrideLimit(l.id))} title="Unblock for 15 more minutes today">
      +15 min
    </Button>
  );
  const toggle = <Toggle touch={phone} label={`Limit for ${l.name} enabled`} checked={l.enabled} onChange={(on) => run((phrase) => api.setLimit({ ...l, enabled: on }, phrase))} />;
  const remove = <ConfirmButton size={size} label="Delete…" confirmLabel="Delete limit" tone="danger" onConfirm={() => run((phrase) => api.deleteLimit(l.id, phrase))} />;

  if (phone)
    return (
      <li className={cx("flex flex-col gap-2 py-3", !l.enabled && "opacity-50")}>
        <div className="flex items-start gap-3">
          <button type="button" onClick={onEdit} className="min-h-11 min-w-0 flex-1 break-words text-left">
            {tags}
            <span className="tabular mt-1 block text-xs text-muted">{sub}</span>
          </button>
          {toggle}
        </div>
        {bar}
        <span className={cx("tabular text-xs", warn ? "text-distraction-ink" : "text-muted")}>{left}</span>
        <div className="flex flex-wrap items-center gap-2">
          {extend}
          <Button size="touch" onClick={onEdit} title={`Edit limit for ${l.name}`}>
            Edit
          </Button>
          {remove}
        </div>
        {gate.prompt}
      </li>
    );

  return (
    <li className={cx("flex flex-wrap items-center gap-x-3.5 gap-y-2 py-3", !l.enabled && "opacity-50")}>
      <span
        aria-hidden="true"
        className={cx(
          "flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] font-semibold",
          warn ? "bg-distraction-soft text-distraction-ink" : "bg-focus-soft text-focus-ink",
        )}
      >
        {name.charAt(0).toUpperCase()}
      </span>
      <button type="button" onClick={onEdit} className="min-w-[160px] flex-1 text-left">
        {tags}
        <span className="tabular mt-1 block truncate text-xs text-muted" title={sub}>
          {sub}
        </span>
      </button>
      <span className="w-28 shrink-0 @md:w-[180px]">
        {bar}
        <span className={cx("tabular mt-1.5 block text-right text-xs", warn ? "text-distraction-ink" : "text-muted")}>
          {left}
        </span>
      </span>
      <span className="flex items-center gap-1.5">
        {extend}
        {toggle}
        <button type="button" onClick={onEdit} className="rounded-lg p-1.5 text-muted hover:bg-sunken hover:text-ink" aria-label={`Edit limit for ${l.name}`}>
          <Pencil size={15} />
        </button>
        {remove}
      </span>
      {gate.prompt}
    </li>
  );
}
