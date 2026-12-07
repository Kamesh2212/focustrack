import { useState } from "react";
import { api } from "../lib/api";
import { useLoad } from "../lib/hooks";
import { fmtDuration, rangeFor, type RangeKey } from "../lib/format";
import { rangeSubtitle, rangeTitle } from "../lib/insights";
import { openPage } from "../lib/nav";
import type { DeviceTotal } from "../lib/types";
import { Card, ErrorNote, cx } from "../components/ui";
import { UrgesCard } from "../components/Mindful";
import { AppList } from "../components/AppList";
import { SiteList } from "../components/SiteList";
import { DeviceBreakdown, DeviceComparison, hasSeveral, useDeviceFilter } from "../components/Devices";
import { InsightsRange } from "../components/insights/InsightsRange";
import { Totals } from "../components/insights/Totals";
import { KindsChart } from "../components/insights/KindsChart";
import { CategoriesCard } from "../components/insights/CategoriesCard";
import { HeatmapCard } from "../components/insights/HeatmapCard";
import { ChangesCard } from "../components/insights/ChangesCard";
import { WeekdaysCard } from "../components/insights/WeekdaysCard";
import { MonthsCard } from "../components/insights/MonthsCard";
import { FOCUS_RING } from "../components/insights/shared";

function deviceLabel(device: string, devices: DeviceTotal[] | undefined): string {
  if (device === "all") return "all devices";
  if (device === "desktop") return "computers";
  if (device === "mobile") return "phones & tablets";
  return devices?.find((d) => d.id === device)?.name ?? "all devices";
}

function SeeAll({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} className={cx("rounded text-xs font-medium text-focus-ink hover:underline", FOCUS_RING)}>
      See all
    </button>
  );
}

/** Insights › Overview: totals, kinds of time, categories, when you are on screen and how days compare. */
export default function Insights() {
  const [range, setRange] = useState<RangeKey>("7d");
  const [custom, setCustom] = useState(rangeFor("7d"));
  const { from, to } = rangeFor(range, custom);
  const [device, setDevice] = useDeviceFilter();
  const { data: r, error } = useLoad(() => api.report(from, to, device), [from, to, device]);
  const insights = useLoad(() => api.insights(), []);
  const monthly = useLoad(() => api.monthly(device), [device]);
  // Every device, whatever the filter: the report only lists the ones it covers.
  const devices = useLoad(() => api.devices(from, to), [from, to]);

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="min-w-[220px] flex-1">
          <h1 className="font-display text-[30px] font-semibold leading-tight tracking-tight">{rangeTitle(range, from, to)}</h1>
          <p className="mt-1 min-h-[1.25rem] text-[13px] text-muted">{rangeSubtitle(from, to, deviceLabel(device, devices.data ?? undefined))}</p>
        </div>
        <InsightsRange
          range={range}
          onRange={setRange}
          custom={custom}
          onCustom={setCustom}
          devices={devices.data ?? undefined}
          device={device}
          onDevice={setDevice}
        />
      </header>
      <ErrorNote error={error} />
      {!r ? (
        !error && <p className="py-10 text-center text-sm text-muted">Loading…</p>
      ) : (
        <>
          <Totals r={r} />
          <div className="grid grid-cols-1 gap-5 min-[900px]:grid-cols-12">
            <KindsChart r={r} />
            <CategoriesCard categories={r.categories} />
          </div>
          <div className="grid grid-cols-1 gap-5 min-[900px]:grid-cols-12">
            <HeatmapCard grid={r.heatmap} peakHour={r.peakHour} />
            <ChangesCard insights={insights.data ?? []} />
          </div>
          <div className={cx("grid grid-cols-1 gap-5", monthly.data?.some((m) => m.activeSecs > 0) && "min-[900px]:grid-cols-2")}>
            <WeekdaysCard days={r.days} weekdayAvg={r.weekdayAvgSecs} weekendAvg={r.weekendAvgSecs} />
            <MonthsCard months={monthly.data} />
          </div>
          {hasSeveral(r.devices) && (
            <DeviceBreakdown devices={r.devices} uniqueSecs={r.devicesUniqueSecs} onPick={setDevice} title="Devices in this period" />
          )}
          {r.comparison.length > 1 && <DeviceComparison devices={r.comparison} onPick={setDevice} />}
          <div className="grid grid-cols-1 gap-5 min-[900px]:grid-cols-2">
            <Card title="Applications" action={<SeeAll label="See all applications" onClick={() => openPage("applications")} />}>
              <AppList apps={r.apps} limit={5} empty="No application usage in this period." />
            </Card>
            <Card
              title="Websites"
              action={
                <span className="flex items-center gap-3">
                  {r.siteSecs > 0 && <span className="tabular text-xs text-muted">{fmtDuration(r.siteSecs)} total</span>}
                  <SeeAll label="See all websites" onClick={() => openPage("applications")} />
                </span>
              }
            >
              <SiteList sites={r.sites} limit={5} empty="No website usage in this period." />
            </Card>
          </div>
          <UrgesCard from={from} to={to} />
        </>
      )}
    </div>
  );
}
