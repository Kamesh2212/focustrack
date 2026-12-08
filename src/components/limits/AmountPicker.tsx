import { fmtDuration } from "../../lib/format";
import type { LimitPeriod } from "../../lib/types";
import { Segmented, cx } from "../ui";
import { FIELD, PRESETS, WEEKDAYS, type Draft } from "./limit";

/** A week's budget starts at a week of the daily limit, and back. */
function switchPeriod(d: Draft, period: LimitPeriod): Draft {
  return {
    ...d,
    period,
    hours:
      period === "week" && d.period === "day"
        ? Math.min(167, d.hours * 7 + Math.floor((d.minutes * 7) / 60))
        : period === "day" && d.period === "week"
          ? Math.min(23, Math.floor(d.hours / 7))
          : d.hours,
    minutes: period === d.period ? d.minutes : period === "week" ? (d.minutes * 7) % 60 : 0,
  };
}

/** How much: per day or per week, hours and minutes, presets, and own limits for some weekdays. */
export function AmountPicker({ d, onChange }: { d: Draft; onChange: (d: Draft) => void }) {
  const limitSecs = d.hours * 3600 + d.minutes * 60;
  const maxHours = d.period === "week" ? 167 : 23;
  return (
    <div className="text-sm">
      <div className="flex flex-wrap items-center gap-3">
        <Segmented<LimitPeriod>
          label="Period"
          value={d.period}
          onChange={(period) => onChange(switchPeriod(d, period))}
          options={[
            { value: "day", label: "Per day" },
            { value: "week", label: "Per week" },
          ]}
        />
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-1.5 text-[13px] text-muted">
            <input
              type="number"
              min={0}
              max={maxHours}
              value={d.hours}
              onChange={(e) => onChange({ ...d, hours: Math.max(0, Math.min(maxHours, Number(e.target.value) || 0)) })}
              className={cx(FIELD, "w-16")}
              aria-label="Hours"
            />
            h
          </label>
          <label className="flex items-center gap-1.5 text-[13px] text-muted">
            <input
              type="number"
              min={0}
              max={59}
              step={5}
              value={d.minutes}
              onChange={(e) => onChange({ ...d, minutes: Math.max(0, Math.min(59, Number(e.target.value) || 0)) })}
              className={cx(FIELD, "w-16")}
              aria-label="Minutes"
            />
            m
          </label>
        </div>
      </div>
      {d.period === "week" && <p className="mt-2 text-xs text-muted">A week runs Monday to Sunday.</p>}
      <div role="group" aria-label="Presets" className="mt-3 flex flex-wrap gap-1.5">
        {PRESETS.map((m) => (
          <button
            key={m}
            type="button"
            aria-pressed={limitSecs === m * 60}
            onClick={() => onChange({ ...d, hours: Math.floor(m / 60), minutes: m % 60 })}
            className={cx(
              "h-8 rounded-full border px-3 text-xs transition-colors",
              limitSecs === m * 60
                ? "border-transparent bg-focus-soft font-semibold text-focus-ink"
                : "border-line-strong text-muted hover:text-ink",
            )}
          >
            {fmtDuration(m * 60)}
          </button>
        ))}
      </div>
      {d.period === "day" && <DayPlan d={d} onChange={(dayMins) => onChange({ ...d, dayMins })} usual={limitSecs} />}
    </div>
  );
}

/** #31: some weekdays can have their own limit (none at all on school days, more at the weekend). */
function DayPlan({ d, usual, onChange }: { d: Draft; usual: number; onChange: (dayMins: (number | null)[]) => void }) {
  const anySet = d.dayMins.some((m) => m !== null);
  return (
    <div className="mt-3">
      <div className="grid grid-cols-7 gap-1 @md:gap-1.5">
        {WEEKDAYS.map((name, i) => (
          <label key={name} className="flex min-w-0 flex-col items-center gap-1 text-[11px] text-muted">
            {name}
            {/* No spinner arrows: they'd leave no room for "120" in these narrow boxes. */}
            <input
              type="number"
              min={0}
              max={1440}
              step={15}
              value={d.dayMins[i] ?? ""}
              placeholder={String(Math.round(usual / 60))}
              onChange={(e) => {
                const next = [...d.dayMins];
                next[i] = e.target.value === "" ? null : Math.max(0, Math.min(1440, Math.round(Number(e.target.value) || 0)));
                onChange(next);
              }}
              className={cx(
                "tabular h-[38px] w-full min-w-0 rounded-[10px] border bg-sunken px-0.5 text-center text-sm text-ink [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none",
                d.dayMins[i] !== null && d.dayMins[i] !== undefined ? "border-focus" : "border-line-strong",
              )}
              aria-label={`${name} limit in minutes`}
            />
          </label>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-muted">
        <span>Leave a day blank to use the usual limit. 0 blocks it all day.</span>
        {anySet && (
          <button type="button" onClick={() => onChange(Array(7).fill(null))} className="text-focus-ink hover:underline">
            Clear days
          </button>
        )}
      </div>
    </div>
  );
}
