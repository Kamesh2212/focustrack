import { useState } from "react";
import { api } from "../lib/api";
import { useLoad } from "../lib/hooks";
import { rangeFor, type RangeKey } from "../lib/format";
import { openPage } from "../lib/nav";
import { ErrorNote, cx } from "../components/ui";
import { deviceColors, useDeviceFilter } from "../components/Devices";
import { RangeChips } from "../components/insights/InsightsRange";
import { DeviceTotals } from "../components/devices/DeviceTotals";
import { DeviceCard } from "../components/devices/DeviceCard";
import { LinkedDevices } from "../components/devices/LinkedDevices";

const RANGES: RangeKey[] = ["today", "7d", "30d"];

/** Insights › Devices (#120): combined and unique time, each device's numbers, and managing synced devices. */
export default function Devices() {
  const [range, setRange] = useState<RangeKey>("7d");
  const { from, to } = rangeFor(range);
  const [, setDevice] = useDeviceFilter();
  const { data: r, error } = useLoad(() => api.report(from, to, "all"), [from, to]);
  const sync = useLoad(() => api.syncStatus(), []);
  const signedIn = !!sync.data?.signedIn && sync.data.state !== "signed_out";
  const several = (r?.comparison.length ?? 0) > 1;
  const colorOf = deviceColors([{ devices: r?.devices ?? [] }]);

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="min-w-[200px] flex-1 font-display text-[30px] font-semibold leading-tight tracking-tight">Your devices</h1>
        <RangeChips range={range} onRange={setRange} keys={RANGES} />
      </header>
      <ErrorNote error={error} />
      {!r ? (
        !error && <p className="py-10 text-center text-sm text-muted">Loading…</p>
      ) : (
        <section aria-label="Time per device" className="grid grid-cols-1 gap-5 min-[900px]:grid-cols-12">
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
