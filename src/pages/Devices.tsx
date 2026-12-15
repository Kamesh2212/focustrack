import { useState } from "react";
import { api } from "../lib/api";
import { useLoad } from "../lib/hooks";
import { rangeFor, type RangeKey } from "../lib/format";
import { openPage, usePhoneLayout } from "../lib/nav";
import { combinedSecs, sharePct } from "../lib/devices";
import { ErrorNote, cx } from "../components/ui";
import { PageHeader } from "../components/PageHeader";
import { deviceColors, useDeviceFilter } from "../components/Devices";
import { RangeChips } from "../components/insights/InsightsRange";
import { RangeChip } from "../components/insights/PhoneRange";
import { FilterBar } from "../components/FilterBar";
import { DeviceTotals } from "../components/devices/DeviceTotals";
import { DeviceCard } from "../components/devices/DeviceCard";
import { LinkedDevices } from "../components/devices/LinkedDevices";

const RANGES: RangeKey[] = ["today", "7d", "30d"];

/** Insights › Devices (#120): combined and unique time, each device's numbers, and managing synced devices. */
export default function Devices() {
  const phone = usePhoneLayout();
  const gap = phone ? "gap-3" : "gap-5";
  const [range, setRange] = useState<RangeKey>("7d");
  const { from, to } = rangeFor(range);
  const [, setDevice] = useDeviceFilter();
  const { data: r, error } = useLoad(() => api.report(from, to, "all"), [from, to]);
  const sync = useLoad(() => api.syncStatus(), []);
  const signedIn = !!sync.data?.signedIn && sync.data.state !== "signed_out";
  const several = (r?.comparison.length ?? 0) > 1;
  const colorOf = deviceColors([{ devices: r?.devices ?? [] }]);

  return (
    <div className={cx("flex flex-col", gap)}>
      <PageHeader
        title={phone ? "Devices" : "Your devices"}
        className=""
        rowClassName="items-center gap-3"
        titleClassName="min-w-[200px] flex-1"
        controls={
          phone ? (
            <FilterBar>
              <RangeChip range={range} onRange={setRange} keys={RANGES} />
            </FilterBar>
          ) : (
            <RangeChips range={range} onRange={setRange} keys={RANGES} />
          )
        }
      />
      <ErrorNote error={error} />
      {!r ? (
        !error && <p className="py-10 text-center text-sm text-muted">Loading…</p>
      ) : (
        <section aria-label="Time per device" className={cx("grid grid-cols-1 min-[900px]:grid-cols-12", gap)}>
          <DeviceTotals
            devices={r.devices}
            uniqueSecs={r.devicesUniqueSecs}
            colorOf={colorOf}
            className={cx(several ? "min-[900px]:col-span-4" : "min-[900px]:col-span-12")}
          />
          {several && (
            <div className="@container min-w-0 min-[900px]:col-span-8">
              <div className="grid grid-cols-1 gap-4 @md:grid-cols-2 @xl:grid-cols-3">
                {r.comparison.map((d) => (
                  <DeviceCard
                    key={d.id}
                    d={d}
                    color={colorOf(d.id)}
                    share={sharePct(d.activeSecs, combinedSecs(r.devices))}
                    onReport={() => {
                      setDevice(d.id);
                      openPage("overview");
                    }}
                  />
                ))}
              </div>
            </div>
          )}
        </section>
      )}
      {sync.data && <LinkedDevices signedIn={signedIn} />}
    </div>
  );
}
