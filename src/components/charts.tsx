import { useEffect } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { CategoryUsage, DayKinds, DayTotal, MonthTotal } from "../lib/types";
import { dayLabel, fmtDuration, hourLabel, toHours, weekdayShort } from "../lib/format";
import { Empty } from "./ui";

const AXIS = { fontSize: 12, fill: "#94a3b8" };
const ACTIVE = "#6366f1";
const IDLE = "#cbd5e1";

function TooltipBox({ title, rows }: { title: string; rows: { label: string; value: string; color?: string }[] }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg dark:border-slate-700 dark:bg-slate-900">
      <div className="mb-1 font-semibold">{title}</div>
      {rows.map((r) => (
        <div key={r.label} className="flex items-center gap-2">
          {r.color && <span className="h-2 w-2 rounded-full" style={{ background: r.color }} />}
          <span className="text-slate-500 dark:text-slate-400">{r.label}</span>
          <span className="tabular ml-auto pl-3 font-medium">{r.value}</span>
        </div>
      ))}
    </div>
  );
}

/** Stacked active/idle bars per day. */
export function DailyChart({ days, height = 220 }: { days: DayTotal[]; height?: number }) {
  const short = days.length <= 7;
  const data = days.map((d) => ({
    ...d,
    label: short ? weekdayShort(d.day) : dayLabel(d.day),
    active: toHours(d.activeSecs),
    idle: toHours(d.idleSecs),
  }));
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 4, right: 4, left: -16, bottom: 0 }}>
        <CartesianGrid vertical={false} strokeOpacity={0.15} />
        <XAxis dataKey="label" tick={AXIS} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={8} />
        <YAxis tick={AXIS} tickLine={false} axisLine={false} unit="h" allowDecimals={false} />
        <Tooltip
          cursor={{ fill: "rgba(148,163,184,0.12)" }}
          content={({ active, payload }) => {
            if (!active || !payload?.length) return null;
            const d = payload[0].payload as DayTotal;
            return (
              <TooltipBox
                title={dayLabel(d.day)}
                rows={[
                  { label: "Active", value: fmtDuration(d.activeSecs), color: ACTIVE },
                  { label: "Idle", value: fmtDuration(d.idleSecs), color: IDLE },
                ]}
              />
            );
          }}
        />
        <Bar dataKey="active" stackId="t" fill={ACTIVE} radius={[0, 0, 0, 0]} maxBarSize={36} />
        <Bar dataKey="idle" stackId="t" fill={IDLE} radius={[4, 4, 0, 0]} maxBarSize={36} />
      </BarChart>
    </ResponsiveContainer>
  );
}

const WEEKEND = "#f59e0b";

/** Average active time per day of the week, Monday first; weekends stand out (#30). */
export function weekdayAverages(days: DayTotal[]) {
  const sums = Array.from({ length: 7 }, () => ({ secs: 0, days: 0 }));
  for (const d of days) {
    if (d.activeSecs <= 0) continue;
    const [y, m, day] = d.day.split("-").map(Number);
    const i = (new Date(y, m - 1, day).getDay() + 6) % 7; // Monday = 0
    sums[i].secs += d.activeSecs;
    sums[i].days += 1;
  }
  // 2024-01-01 was a Monday: names in the user's language.
  return sums.map((s, i) => ({
    i,
    label: new Date(2024, 0, 1 + i).toLocaleDateString(undefined, { weekday: "short" }),
    name: new Date(2024, 0, 1 + i).toLocaleDateString(undefined, { weekday: "long" }),
    weekend: i >= 5,
    avgSecs: s.days ? Math.round(s.secs / s.days) : 0,
    days: s.days,
  }));
}

export function WeekdayChart({ days, height = 200 }: { days: DayTotal[]; height?: number }) {
  const data = weekdayAverages(days).map((d) => ({ ...d, hours: toHours(d.avgSecs) }));
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 4, right: 4, left: -16, bottom: 0 }}>
        <CartesianGrid vertical={false} strokeOpacity={0.15} />
        <XAxis dataKey="label" tick={AXIS} tickLine={false} axisLine={false} interval={0} />
        <YAxis tick={AXIS} tickLine={false} axisLine={false} unit="h" allowDecimals={false} />
        <Tooltip
          cursor={{ fill: "rgba(148,163,184,0.12)" }}
          content={({ active, payload }) => {
            if (!active || !payload?.length) return null;
            const d = payload[0].payload as ReturnType<typeof weekdayAverages>[number];
            return (
              <TooltipBox
                title={`Average ${d.name}`}
                rows={[
                  { label: "Active", value: d.days ? fmtDuration(d.avgSecs) : "No data", color: d.weekend ? WEEKEND : ACTIVE },
                  { label: "Days used", value: String(d.days) },
                ]}
              />
            );
          }}
        />
        <Bar dataKey="hours" radius={[4, 4, 0, 0]} maxBarSize={40}>
          {data.map((d) => (
            <Cell key={d.i} fill={d.weekend ? WEEKEND : ACTIVE} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

function monthLabel(month: string, withYear: boolean): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(undefined, withYear ? { month: "short", year: "2-digit" } : { month: "short" });
}

/** Average active time per used day, month by month (#30). */
export function MonthlyChart({ months, height = 200 }: { months: MonthTotal[]; height?: number }) {
  const years = new Set(months.map((m) => m.month.slice(0, 4))).size > 1;
  const data = months.map((m) => ({
    ...m,
    label: monthLabel(m.month, years),
    avgSecs: m.activeDays ? Math.round(m.activeSecs / m.activeDays) : 0,
    hours: m.activeDays ? toHours(m.activeSecs / m.activeDays) : 0,
  }));
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 4, right: 4, left: -16, bottom: 0 }}>
        <CartesianGrid vertical={false} strokeOpacity={0.15} />
        <XAxis dataKey="label" tick={AXIS} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={4} />
        <YAxis tick={AXIS} tickLine={false} axisLine={false} unit="h" allowDecimals={false} />
        <Tooltip
          cursor={{ fill: "rgba(148,163,184,0.12)" }}
          content={({ active, payload }) => {
            if (!active || !payload?.length) return null;
            const d = payload[0].payload as (typeof data)[number];
            const [y, m] = d.month.split("-").map(Number);
            return (
              <TooltipBox
                title={new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: "long", year: "numeric" })}
                rows={[
                  { label: "Average day", value: fmtDuration(d.avgSecs), color: ACTIVE },
                  { label: "Total", value: fmtDuration(d.activeSecs) },
                  { label: "Days used", value: String(d.activeDays) },
                ]}
              />
            );
          }}
        />
        <Bar dataKey="hours" fill={ACTIVE} radius={[4, 4, 0, 0]} maxBarSize={40} />
      </BarChart>
    </ResponsiveContainer>
  );
}

/** Active minutes per hour of day. */
export function HourlyChart({ hourly, height = 160 }: { hourly: number[]; height?: number }) {
  const data = hourly.map((secs, h) => ({ h, label: hourLabel(h), mins: Math.round(secs / 60), secs }));
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
        <XAxis dataKey="label" tick={AXIS} tickLine={false} axisLine={false} interval={2} />
        <YAxis tick={AXIS} tickLine={false} axisLine={false} unit="m" allowDecimals={false} />
        <Tooltip
          cursor={{ fill: "rgba(148,163,184,0.12)" }}
          content={({ active, payload }) => {
            if (!active || !payload?.length) return null;
            const d = payload[0].payload as { h: number; secs: number };
            return (
              <TooltipBox
                title={`${String(d.h).padStart(2, "0")}:00 – ${String(d.h + 1).padStart(2, "0")}:00`}
                rows={[{ label: "Active", value: fmtDuration(d.secs), color: ACTIVE }]}
              />
            );
          }}
        />
        <Bar dataKey="mins" fill={ACTIVE} radius={[3, 3, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function CategoryDonut({ categories }: { categories: CategoryUsage[] }) {
  const total = categories.reduce((s, c) => s + c.secs, 0);
  if (!total) return <Empty>No categorised usage yet.</Empty>;
  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row lg:flex-col xl:flex-row">
      <div className="relative h-40 w-40 shrink-0">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={categories} dataKey="secs" nameKey="name" innerRadius={50} outerRadius={75} paddingAngle={1.5} stroke="none">
              {categories.map((c) => (
                <Cell key={c.name} fill={c.color} />
              ))}
            </Pie>
            <Tooltip
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const c = payload[0].payload as CategoryUsage;
                return <TooltipBox title={c.name} rows={[{ label: "Time", value: fmtDuration(c.secs), color: c.color }]} />;
              }}
            />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="tabular text-lg font-semibold">{fmtDuration(total)}</span>
          <span className="text-[11px] text-slate-500">tracked</span>
        </div>
      </div>
      <ul className="w-full space-y-1.5 text-sm">
        {categories.map((c) => (
          <li key={c.name} className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: c.color }} />
            <span className="truncate">{c.name}</span>
            <span className="tabular ml-auto text-slate-500 dark:text-slate-400">
              {fmtDuration(c.secs)} · {Math.round((c.secs / total) * 100)}%
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** 7 x 24 grid of active time; darker = busier. */
export function Heatmap({ grid }: { grid: number[][] }) {
  const max = Math.max(1, ...grid.flat());
  return (
    // Cells shrink with the card (phones included): no sideways scrolling.
    <div>
      <div className="grid w-full gap-[2px] sm:gap-[3px]" style={{ gridTemplateColumns: "30px repeat(24, minmax(0, 1fr))" }}>
        <span />
        {Array.from({ length: 24 }, (_, h) => (
          <span key={h} className="overflow-visible whitespace-nowrap text-center text-[10px] text-slate-400">
            {h % 3 === 0 ? hourLabel(h) : ""}
          </span>
        ))}
        {grid.map((row, wd) => (
          <div key={wd} className="contents">
            <span className="pr-1 text-right text-[11px] leading-[18px] text-slate-500">{WEEKDAYS[wd]}</span>
            {row.map((secs, h) => (
              <span
                key={h}
                title={`${WEEKDAYS[wd]} ${String(h).padStart(2, "0")}:00 · ${fmtDuration(secs)}`}
                className="h-[18px] rounded-[3px] bg-slate-100 dark:bg-slate-800"
                style={secs > 0 ? { background: ACTIVE, opacity: 0.15 + 0.85 * (secs / max) } : undefined}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

const KIND_COLORS = { productive: "#10b981", neutral: "#94a3b8", distracting: "#ef4444" };

/** Productive / neutral / distracting time per day (browser time counted by website). */
export function ProductivityChart({ days, height = 220 }: { days: DayKinds[]; height?: number }) {
  const short = days.length <= 7;
  const data = days.map((d) => ({
    ...d,
    label: short ? weekdayShort(d.day) : dayLabel(d.day),
    productive: toHours(d.productiveSecs),
    neutral: toHours(d.neutralSecs),
    distracting: toHours(d.distractingSecs),
  }));
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 4, right: 4, left: -16, bottom: 0 }}>
        <CartesianGrid vertical={false} strokeOpacity={0.15} />
        <XAxis dataKey="label" tick={AXIS} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={8} />
        <YAxis tick={AXIS} tickLine={false} axisLine={false} unit="h" allowDecimals={false} />
        <Tooltip
          cursor={{ fill: "rgba(148,163,184,0.12)" }}
          content={({ active, payload }) => {
            if (!active || !payload?.length) return null;
            const d = payload[0].payload as DayKinds;
            const total = d.productiveSecs + d.neutralSecs + d.distractingSecs;
            return (
              <TooltipBox
                title={`${dayLabel(d.day)} · ${total ? Math.round((d.productiveSecs / total) * 100) : 0}% productive`}
                rows={[
                  { label: "Productive", value: fmtDuration(d.productiveSecs), color: KIND_COLORS.productive },
                  { label: "Neutral", value: fmtDuration(d.neutralSecs), color: KIND_COLORS.neutral },
                  { label: "Distracting", value: fmtDuration(d.distractingSecs), color: KIND_COLORS.distracting },
                ]}
              />
            );
          }}
        />
        <Bar dataKey="productive" stackId="k" fill={KIND_COLORS.productive} maxBarSize={36} />
        <Bar dataKey="neutral" stackId="k" fill={KIND_COLORS.neutral} maxBarSize={36} />
        <Bar dataKey="distracting" stackId="k" fill={KIND_COLORS.distracting} radius={[4, 4, 0, 0]} maxBarSize={36} />
      </BarChart>
    </ResponsiveContainer>
  );
}

/**
 * Touch screens: a chart's tooltip stays up after the finger lifts (there's no
 * "mouse leave" on touch). Hide every chart tooltip shortly after a touch ends.
 */
export function useTouchTooltipReset() {
  useEffect(() => {
    let timer: number | undefined;
    const onTouchEnd = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        for (const w of document.querySelectorAll(".recharts-wrapper")) {
          for (const el of [w, w.querySelector("svg")]) {
            el?.dispatchEvent(new MouseEvent("mouseout", { bubbles: true, relatedTarget: document.body }));
            el?.dispatchEvent(new MouseEvent("mouseleave", { bubbles: false, relatedTarget: document.body }));
          }
        }
      }, 2500);
    };
    window.addEventListener("touchend", onTouchEnd, { passive: true });
    return () => {
      window.removeEventListener("touchend", onTouchEnd);
      window.clearTimeout(timer);
    };
  }, []);
}
