import { useState } from "react";
import { Laptop, Smartphone } from "lucide-react";
import type { DeviceStats, DeviceTotal } from "../lib/types";
import { fmtDuration } from "../lib/format";
import { Card, cx } from "./ui";

const KEY = "ft-device-filter";
const MOBILE = ["android", "ios"];

/** The device filter, remembered on this computer. */
export function useDeviceFilter(): [string, (v: string) => void] {
  const [value, setValue] = useState<string>(() => {
    try {
      return localStorage.getItem(KEY) ?? "all";
    } catch {
      return "all";
    }
  });
  const set = (v: string) => {
    setValue(v);
    try {
      localStorage.setItem(KEY, v);
    } catch {
      /* not remembered; fine */
    }
  };
  return [value, set];
}

/** More than one device has ever contributed data. */
export function hasSeveral(devices: DeviceTotal[] | undefined): boolean {
  return (devices?.length ?? 0) > 1;
}

function ago(ts: string | null): string | null {
  if (!ts) return null;
  const ms = Date.now() - new Date(ts.replace(" ", "T")).getTime();
  if (Number.isNaN(ms) || ms < 0) return null;
  if (ms < 90_000) return "up to date";
  if (ms < 3_600_000) return `up to ${Math.round(ms / 60_000)} min ago`;
  if (ms < 86_400_000) return `up to ${Math.round(ms / 3_600_000)} h ago`;
  return `last data ${Math.round(ms / 86_400_000)} days ago`;
}

export function PlatformIcon({ platform, size = 16 }: { platform: string; size?: number }) {
  return MOBILE.includes(platform) ? <Smartphone size={size} /> : <Laptop size={size} />;
}

/** "All devices / Computers / Phones / each device" (only when there's more than one device). */
export function DevicePicker({ devices, value, onChange }: { devices: DeviceTotal[]; value: string; onChange: (v: string) => void }) {
  if (!hasSeveral(devices)) return null;
  const hasMobile = devices.some((d) => MOBILE.includes(d.platform));
  const known = value === "all" || value === "desktop" || value === "mobile" || devices.some((d) => d.id === value);
  return (
    <select
      value={known ? value : "all"}
      onChange={(e) => onChange(e.target.value)}
      aria-label="Show devices"
      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900"
    >
      <option value="all">All devices</option>
      <option value="desktop">Computers</option>
      {hasMobile && <option value="mobile">Phones & tablets</option>}
      <optgroup label="One device">
        {devices.map((d) => (
          <option key={d.id} value={d.id}>
            {d.name}
            {d.current ? " (this device)" : ""}
          </option>
        ))}
      </optgroup>
    </select>
  );
}

/** "Home PC 2h · Pixel 8 30m" under an app or website (#63). */
export function DeviceParts({ parts }: { parts: { id: string; name: string; platform: string; secs: number }[] }) {
  if (parts.length < 2) return null;
  return (
    <div className="mt-0.5 flex flex-wrap gap-x-2.5 text-xs text-slate-500">
      {parts.map((p) => (
        <span key={p.id} className="tabular inline-flex items-center gap-1">
          <PlatformIcon platform={p.platform} size={11} />
          {p.name} {fmtDuration(p.secs)}
        </span>
      ))}
    </div>
  );
}

/** Time per device, with combined and unique totals (#64, #65). */
export function DeviceBreakdown({
  devices,
  uniqueSecs,
  onPick,
  title = "Devices",
}: {
  devices: DeviceTotal[];
  uniqueSecs: number;
  onPick?: (id: string) => void;
  title?: string;
}) {
  const combined = devices.reduce((s, d) => s + d.activeSecs, 0);
  const max = Math.max(1, ...devices.map((d) => d.activeSecs));
  if (!hasSeveral(devices)) {
    return (
      <Card title={title}>
        <p className="text-sm text-slate-500">
          Only this device so far. To see your other computers and phones here, sign in under{" "}
          <b>Settings → Account & Sync</b> on each of them.
        </p>
      </Card>
    );
  }
  return (
    <Card title={title}>
      <div className="mb-3 grid grid-cols-2 gap-3 text-sm">
        <div>
          <div className="text-xs uppercase tracking-wide text-slate-500">Combined</div>
          <div className="tabular text-lg font-semibold">{fmtDuration(combined)}</div>
          <div className="text-xs text-slate-500">every device added up</div>
        </div>
        <div>
          <div className="text-xs uppercase tracking-wide text-slate-500">Unique</div>
          <div className="tabular text-lg font-semibold">{fmtDuration(uniqueSecs)}</div>
          <div className="text-xs text-slate-500">time on two devices at once counted once</div>
        </div>
      </div>
      <ul className="space-y-2">
        {devices.map((d) => (
          <li key={d.id}>
            <button
              type="button"
              onClick={() => onPick?.(d.id)}
              disabled={!onPick}
              className="w-full rounded-lg px-1 py-1 text-left hover:bg-slate-50 disabled:hover:bg-transparent dark:hover:bg-slate-800/50"
              title={onPick ? `Show only ${d.name}` : undefined}
            >
              <div className="flex items-center gap-2 text-sm">
                <span className="text-slate-400">
                  <PlatformIcon platform={d.platform} />
                </span>
                <span className="truncate font-medium">{d.name}</span>
                {d.current && (
                  <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-xs text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">This device</span>
                )}
                <span className="tabular ml-auto">{fmtDuration(d.activeSecs)}</span>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                <div
                  className={cx("h-full rounded-full", MOBILE.includes(d.platform) ? "bg-emerald-500" : "bg-indigo-500")}
                  style={{ width: `${Math.round((d.activeSecs / max) * 100)}%` }}
                />
              </div>
              {!d.current && ago(d.lastActivity) && <div className="mt-0.5 text-xs text-slate-500">{ago(d.lastActivity)}</div>}
            </button>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** Devices side by side (#65): which one takes your time, and for what. */
export function DeviceComparison({ devices, onPick }: { devices: DeviceStats[]; onPick?: (id: string) => void }) {
  const most = devices[0];
  const sum = (mobile: boolean) => devices.filter((d) => MOBILE.includes(d.platform) === mobile).reduce((s, d) => s + d.activeSecs, 0);
  const phones = sum(true);
  const computers = sum(false);
  const leisure = [...devices].sort((a, b) => b.distractingSecs - a.distractingSecs)[0];
  const work = [...devices].sort((a, b) => b.productiveSecs - a.productiveSecs)[0];
  return (
    <Card title="Compare devices">
      <ul className="mb-3 space-y-1 text-sm text-slate-600 dark:text-slate-300">
        <li>
          Most used: <b>{most.name}</b> ({fmtDuration(most.activeSecs)})
        </li>
        {phones > 0 && computers > 0 && (
          <li>
            Computers {fmtDuration(computers)} · phones {fmtDuration(phones)}
          </li>
        )}
        {work && work.productiveSecs > 0 && (
          <li>
            Most productive time on <b>{work.name}</b>
            {leisure && leisure.distractingSecs > 0 && leisure.id !== work.id && (
              <>
                , most entertainment and social on <b>{leisure.name}</b>
              </>
            )}
          </li>
        )}
      </ul>
      <div>
        {/* Phones: device, total and daily average; the rest under the name. No sideways scrolling. */}
        <table className="w-full table-fixed text-sm sm:table-auto">
          <thead>
            <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500 dark:border-slate-800">
              <th className="py-2 pr-3 font-medium">Device</th>
              <th className="w-[4.5rem] py-2 pr-3 text-right font-medium sm:w-auto">Total</th>
              <th className="w-[4.5rem] py-2 pr-0 text-right font-medium sm:w-auto sm:pr-3">Daily avg</th>
              <th className="hidden py-2 pr-3 text-right font-medium sm:table-cell">Weekday / weekend</th>
              <th className="hidden w-[22%] py-2 pr-3 font-medium sm:table-cell">Productive vs distracting</th>
              <th className="hidden py-2 font-medium sm:table-cell">Mostly</th>
            </tr>
          </thead>
          <tbody>
            {devices.map((d) => {
              const both = Math.max(1, d.productiveSecs + d.distractingSecs);
              return (
                <tr
                  key={d.id}
                  onClick={() => onPick?.(d.id)}
                  className={cx("border-b border-slate-100 last:border-0 dark:border-slate-800/60", onPick && "cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50")}
                  title={onPick ? `Show the report for ${d.name}` : undefined}
                >
                  <td className="py-2.5 pr-3">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="shrink-0 text-slate-400">
                        <PlatformIcon platform={d.platform} />
                      </span>
                      <span className="truncate font-medium sm:whitespace-nowrap">{d.name}</span>
                    </div>
                    <div className="mt-1.5 sm:hidden">
                      <div className="flex h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                        <div className="bg-emerald-500" style={{ width: `${(d.productiveSecs / both) * 100}%` }} />
                        <div className="bg-rose-400" style={{ width: `${(d.distractingSecs / both) * 100}%` }} />
                      </div>
                      <div className="mt-1 truncate text-xs text-slate-500">{[d.topCategory, d.topApp].filter(Boolean).join(" · ") || "—"}</div>
                    </div>
                  </td>
                  <td className="tabular whitespace-nowrap py-2.5 pr-3 text-right font-medium">{fmtDuration(d.activeSecs)}</td>
                  <td className="tabular whitespace-nowrap py-2.5 pr-0 text-right sm:pr-3">{fmtDuration(d.dailyAvgSecs)}</td>
                  <td className="tabular hidden whitespace-nowrap py-2.5 pr-3 text-right text-slate-500 sm:table-cell">
                    {fmtDuration(d.weekdayAvgSecs)} / {fmtDuration(d.weekendAvgSecs)}
                  </td>
                  <td className="hidden py-2.5 pr-3 sm:table-cell">
                    <div className="flex h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800" title={`Productive ${fmtDuration(d.productiveSecs)} · distracting ${fmtDuration(d.distractingSecs)}`}>
                      <div className="bg-emerald-500" style={{ width: `${(d.productiveSecs / both) * 100}%` }} />
                      <div className="bg-rose-400" style={{ width: `${(d.distractingSecs / both) * 100}%` }} />
                    </div>
                  </td>
                  <td className="hidden py-2.5 text-xs text-slate-500 sm:table-cell">{[d.topCategory, d.topApp].filter(Boolean).join(" · ") || "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-slate-500">Select a device for its full report.</p>
    </Card>
  );
}

const DEVICE_COLORS = ["#6366f1", "#10b981", "#f59e0b", "#0ea5e9", "#ec4899", "#8b5cf6"];

/** One colour per device, the same in every row of a list (#63). */
export function deviceColors(rows: { devices: { id: string; name: string }[] }[]): (id: string) => string {
  const ids = [...new Map(rows.flatMap((r) => r.devices).map((d) => [d.id, d.name])).entries()]
    .sort((a, b) => a[1].localeCompare(b[1]))
    .map(([id]) => id);
  return (id) => DEVICE_COLORS[Math.max(0, ids.indexOf(id)) % DEVICE_COLORS.length];
}

/**
 * A usage bar split by device, with "● Laptop 30m · ● Phone 13m" under it,
 * when more than one device used the app or site; a plain bar otherwise.
 */
export function DeviceSplitBar({
  secs,
  max,
  color,
  devices,
  colorOf,
}: {
  secs: number;
  max: number;
  color: string;
  devices: { id: string; name: string; platform: string; secs: number }[];
  colorOf: (id: string) => string;
}) {
  const width = max > 0 ? Math.max(1.5, (secs / max) * 100) : 0;
  const split = devices.length > 1;
  return (
    <>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
        <div className="flex h-full overflow-hidden rounded-full" style={{ width: `${width}%` }}>
          {split ? (
            devices.map((d) => (
              <div key={d.id} title={`${d.name}: ${fmtDuration(d.secs)}`} style={{ width: `${(d.secs / Math.max(1, secs)) * 100}%`, background: colorOf(d.id) }} />
            ))
          ) : (
            <div className="w-full" style={{ background: color }} />
          )}
        </div>
      </div>
      {split && (
        <div className="mt-1 flex flex-wrap gap-x-3 text-xs text-slate-500">
          {devices.map((d) => (
            <span key={d.id} className="tabular inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full" style={{ background: colorOf(d.id) }} />
              {d.name} {fmtDuration(d.secs)}
            </span>
          ))}
        </div>
      )}
    </>
  );
}
