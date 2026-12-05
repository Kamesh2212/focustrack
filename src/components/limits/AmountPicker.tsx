import { useState } from "react";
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
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
        <span className="text-slate-500">{d.period === "week" ? "Limit per week (Monday to Sunday)" : "Daily limit"}</span>
        <Segmented<LimitPeriod>
          value={d.period}
          onChange={(period) => onChange(switchPeriod(d, period))}
          options={[
            { value: "day", label: "Per day" },
            { value: "week", label: "Per week" },
          ]}
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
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
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {PRESETS.map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => onChange({ ...d, hours: Math.floor(m / 60), minutes: m % 60 })}
            className={cx(
              "rounded-full border px-2.5 py-0.5 text-xs",
              limitSecs === m * 60
                ? "border-indigo-600 bg-indigo-600 text-white"
                : "border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800",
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
  const [open, setOpen] = useState(d.dayMins.some((m) => m !== null));
  // No spinner arrows: they'd leave no room for "120" in these narrow boxes.
  const field =
    "w-full rounded-md border border-slate-200 bg-white px-0.5 py-1 text-center text-sm tabular [appearance:textfield] dark:border-slate-700 dark:bg-slate-900 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none";
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="mt-2 text-xs text-indigo-600 hover:underline dark:text-indigo-400">
        Different limits on some days…
      </button>
    );
  }
  return (
    <div className="mt-3 rounded-lg border border-slate-200 p-2.5 dark:border-slate-700">
      <div className="mb-1.5 flex items-center justify-between text-xs text-slate-500">
        <span>Minutes on each day (blank: {fmtDuration(usual)}; 0: not at all)</span>
        <button
          type="button"
          onClick={() => {
            onChange(Array(7).fill(null));
            setOpen(false);
          }}
          className="text-slate-500 hover:text-rose-600"
        >
          Clear
        </button>
      </div>
      <div className="grid grid-cols-7 gap-1">
        {WEEKDAYS.map((name, i) => (
          <label key={name} className={cx("text-center text-[11px]", i >= 5 ? "text-amber-600 dark:text-amber-400" : "text-slate-500")}>
            {name}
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
              className={cx(field, "mt-0.5")}
              aria-label={`${name} limit in minutes`}
            />
          </label>
        ))}
      </div>
    </div>
  );
}
