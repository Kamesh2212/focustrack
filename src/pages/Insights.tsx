import { useState } from "react";
import { api } from "../lib/api";
import { useLoad } from "../lib/hooks";
import { rangeFor, type RangeKey } from "../lib/format";
import { rangeSubtitle, rangeTitle } from "../lib/insights";
import type { DeviceTotal } from "../lib/types";
import { usePhoneLayout } from "../lib/nav";
import { ErrorNote, cx } from "../components/ui";
import { PageHeader } from "../components/PageHeader";
import { UrgesCard } from "../components/Mindful";
import { useDeviceFilter } from "../components/Devices";
import { InsightsRange } from "../components/insights/InsightsRange";
import { CustomRow, DeviceChip, RangeChip } from "../components/insights/PhoneRange";
import { FilterBar } from "../components/FilterBar";
import { Totals } from "../components/insights/Totals";
import { SplitCard } from "../components/insights/SplitCard";
import { KindsChart } from "../components/insights/KindsChart";
import { CategoriesCard } from "../components/insights/CategoriesCard";
import { HeatmapCard } from "../components/insights/HeatmapCard";
import { ChangesCard } from "../components/insights/ChangesCard";
import { WeekdaysCard } from "../components/insights/WeekdaysCard";
import { MonthsCard } from "../components/insights/MonthsCard";

function deviceLabel(device: string, devices: DeviceTotal[] | undefined): string {
  if (device === "all") return "all devices";
  if (device === "desktop") return "computers";
  if (device === "mobile") return "phones & tablets";
  return devices?.find((d) => d.id === device)?.name ?? "all devices";
}

/** Insights › Overview: totals, kinds of time, categories, when you are on screen and how days compare. */
export default function Insights() {
  const phone = usePhoneLayout();
  const [range, setRange] = useState<RangeKey>("7d");
  const [custom, setCustom] = useState(rangeFor("7d"));
  const { from, to } = rangeFor(range, custom);
  const [device, setDevice] = useDeviceFilter();
  const { data: r, error } = useLoad(() => api.report(from, to, device), [from, to, device]);
  const insights = useLoad(() => api.insights(), []);
  const monthly = useLoad(() => api.monthly(device), [device]);
  // Every device, whatever the filter: the report only lists the ones it covers.
  const devices = useLoad(() => api.devices(from, to), [from, to]);

  const gap = phone ? "gap-3" : "gap-5";

  return (
    <div className={cx("flex flex-col", gap)}>
      <PageHeader
        title={phone ? "Insights" : rangeTitle(range, from, to)}
        subtitle={<span className="block min-h-[1.25rem] text-[13px]">{rangeSubtitle(from, to, deviceLabel(device, devices.data ?? undefined))}</span>}
        className=""
        rowClassName={phone ? "flex-col gap-3" : "items-center gap-x-4 gap-y-3"}
        titleClassName="min-w-[220px] flex-1"
        controls={
          phone ? (
            <FilterBar below={<CustomRow range={range} custom={custom} onCustom={setCustom} />}>
              <RangeChip range={range} onRange={setRange} />
              <DeviceChip devices={devices.data ?? undefined} device={device} onDevice={setDevice} />
            </FilterBar>
          ) : (
            <InsightsRange
              range={range}
              onRange={setRange}
              custom={custom}
              onCustom={setCustom}
              devices={devices.data ?? undefined}
              device={device}
              onDevice={setDevice}
            />
          )
        }
      />
      <ErrorNote error={error} />
      {!r ? (
        !error && <p className="py-10 text-center text-sm text-muted">Loading…</p>
      ) : (
        <>
          <Totals r={r} />
          {phone && <SplitCard r={r} />}
          <div className={cx("grid grid-cols-1 min-[900px]:grid-cols-12", gap)}>
            <KindsChart r={r} />
            <CategoriesCard categories={r.categories} />
          </div>
          <div className={cx("grid grid-cols-1 min-[900px]:grid-cols-12", gap)}>
            <HeatmapCard grid={r.heatmap} peakHour={r.peakHour} />
            <ChangesCard insights={insights.data ?? []} />
          </div>
          <div className={cx("grid grid-cols-1", gap, monthly.data?.some((m) => m.activeSecs > 0) && "min-[900px]:grid-cols-2")}>
            <WeekdaysCard days={r.days} weekdayAvg={r.weekdayAvgSecs} weekendAvg={r.weekendAvgSecs} />
            <MonthsCard months={monthly.data} />
          </div>
          <UrgesCard from={from} to={to} />
        </>
      )}
    </div>
  );
}
