import { useState } from "react";
import { api } from "../lib/api";
import { useLoad } from "../lib/hooks";
import { dayLabel, fmtDuration, pctChange, rangeFor, today, type RangeKey } from "../lib/format";
import { Card, DateInput, ErrorNote, PageHeader, RangePicker, Stat } from "../components/ui";
import { CategoryDonut, DailyChart, Heatmap, HourlyChart, MonthlyChart, ProductivityChart, WeekdayChart } from "../components/charts";
import { InsightList } from "../components/Insights";
import { UrgesCard } from "../components/Mindful";
import { AppList } from "../components/AppList";
import { SiteList } from "../components/SiteList";
import { DeviceBreakdown, DeviceComparison, DevicePicker, hasSeveral, useDeviceFilter } from "../components/Devices";

export default function Reports() {
  const [range, setRange] = useState<RangeKey>("7d");
  const [custom, setCustom] = useState(rangeFor("7d"));
  const { from, to } = rangeFor(range, custom);
  const [device, setDevice] = useDeviceFilter();
  const { data: r, error } = useLoad(() => api.report(from, to, device), [from, to, device]);
  const insights = useLoad(() => api.insights(), []);
  const monthly = useLoad(() => api.monthly(device), [device]);

  const change = r ? pctChange(r.activeSecs, r.prevActiveSecs) : null;
  const productivePct = r && r.activeSecs ? Math.round((r.productiveSecs / r.activeSecs) * 100) : 0;
  const multiDay = from !== to;
  // Weekdays vs weekends needs at least a week to say anything.
  const fullWeek = r ? r.days.length >= 7 : false;
  const weekendDiff = r ? pctChange(r.weekendAvgSecs, r.weekdayAvgSecs) : null;

  return (
    <>
      <PageHeader
        title="Reports"
        subtitle={multiDay ? `${dayLabel(from)} – ${dayLabel(to)}` : dayLabel(from)}
        actions={
          <>
            {r && <DevicePicker devices={r.devices} value={device} onChange={setDevice} />}
            <RangePicker value={range} onChange={setRange} keys={["today", "yesterday", "7d", "30d", "custom"]} />
            {range === "custom" && (
              <div className="flex items-center gap-1.5 text-sm">
                <DateInput value={custom.from} max={custom.to} onChange={(v) => setCustom({ ...custom, from: v })} />
                <span className="text-slate-400">to</span>
                <DateInput value={custom.to} max={today()} onChange={(v) => setCustom({ ...custom, to: v })} />
              </div>
            )}
          </>
        }
      />
      <ErrorNote error={error} />
      {r && (
        <>
          <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
            <Stat
              label="Active time"
              value={fmtDuration(r.activeSecs)}
              hint={change === null ? "No previous period data" : `${change > 0 ? "▲" : change < 0 ? "▼" : ""} ${Math.abs(change)}% vs previous period`}
              tone={change === null ? "default" : change > 0 ? "bad" : "good"}
            />
            <Stat
              label="Idle time"
              value={fmtDuration(r.idleSecs)}
              hint={
                hasSeveral(r.devices) && r.uniqueActiveSecs < r.activeSecs
                  ? `Unique active ${fmtDuration(r.uniqueActiveSecs)} (overlaps counted once)`
                  : `Screen time ${fmtDuration(r.activeSecs + r.idleSecs)}`
              }
            />
            <Stat
              label="Daily average"
              value={fmtDuration(r.dailyAvgSecs)}
              hint={`Weekdays ${fmtDuration(r.weekdayAvgSecs)} · Weekends ${fmtDuration(r.weekendAvgSecs)}`}
            />
            <Stat
              label="Productive share"
              value={`${productivePct}%`}
              hint={r.peakHour === null ? "—" : `Most active ${String(r.peakHour).padStart(2, "0")}:00–${String(r.peakHour + 1).padStart(2, "0")}:00`}
            />
          </div>

          {hasSeveral(r.devices) && (
            <div className="mt-4">
              <DeviceBreakdown devices={r.devices} uniqueSecs={r.devicesUniqueSecs} onPick={setDevice} title="Devices in this period" />
            </div>
          )}
          {r.comparison.length > 1 && (
            <div className="mt-4">
              <DeviceComparison devices={r.comparison} onPick={setDevice} />
            </div>
          )}

          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-2" title={multiDay ? "Daily usage" : "Usage by hour"}>
              {multiDay ? <DailyChart days={r.days} height={240} /> : <HourlyChart hourly={r.hourly} height={240} />}
            </Card>
            <Card title="Categories">
              <CategoryDonut categories={r.categories} />
            </Card>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
            <Card
              className="lg:col-span-2"
              title="Productivity"
              action={
                <span className="tabular text-xs text-slate-500">
                  Focused {fmtDuration(r.focusSecs)} · {r.focusSessions} session{r.focusSessions === 1 ? "" : "s"}
                </span>
              }
            >
              <ProductivityChart days={r.productivity} height={multiDay ? 220 : 160} />
              <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-500">
                <span><span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-emerald-500" />Productive</span>
                <span><span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-slate-400" />Neutral</span>
                <span><span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-rose-500" />Distracting</span>
                <span className="ml-auto">Based on app and website categories</span>
              </div>
            </Card>
            <Card title="Insights">
              <InsightList insights={insights.data ?? []} />
            </Card>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card
              title="Weekdays and weekends"
              action={
                fullWeek &&
                weekendDiff !== null && (
                  <span className="tabular whitespace-nowrap text-xs text-slate-500" title="Weekend days compared with weekdays">
                    Weekends {weekendDiff > 0 ? "+" : ""}
                    {weekendDiff}%
                  </span>
                )
              }
            >
              {fullWeek ? (
                <>
                  <WeekdayChart days={r.days} />
                  <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-500">
                    <span>
                      <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-indigo-500" />
                      Weekdays {fmtDuration(r.weekdayAvgSecs)} a day
                    </span>
                    <span>
                      <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-amber-500" />
                      Weekends {fmtDuration(r.weekendAvgSecs)} a day
                    </span>
                    <span className="ml-auto">Average of the days you used a device</span>
                  </div>
                </>
              ) : (
                <p className="py-10 text-center text-sm text-slate-500">Choose 7 days or more to compare days of the week.</p>
              )}
            </Card>
            <Card title="Month by month" action={<span className="whitespace-nowrap text-xs text-slate-500">Average day</span>}>
              {monthly.data && monthly.data.some((m) => m.activeSecs > 0) ? (
                <MonthlyChart months={monthly.data} />
              ) : (
                <p className="py-10 text-center text-sm text-slate-500">No usage recorded yet.</p>
              )}
            </Card>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card title="Applications">
              <AppList apps={r.apps} limit={10} empty="No application usage in this period." />
            </Card>
            {/* min-w-0 and grid-cols-1: let the heatmap scroll inside its card instead of widening the page. */}
            <div className="grid min-w-0 grid-cols-1 content-start gap-4">
              <Card
                title="Websites"
                action={r.siteSecs > 0 && <span className="tabular text-xs text-slate-500">{fmtDuration(r.siteSecs)} total</span>}
              >
                <SiteList sites={r.sites} limit={8} empty="No website usage in this period." />
              </Card>
              {multiDay && (
                <Card title="Activity by hour">
                  <HourlyChart hourly={r.hourly} height={150} />
                </Card>
              )}
              <Card title="Activity heatmap">
                <Heatmap grid={r.heatmap} />
              </Card>
              <UrgesCard from={from} to={to} />
            </div>
          </div>
        </>
      )}
    </>
  );
}
