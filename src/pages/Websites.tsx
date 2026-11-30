import { useState } from "react";
import { Search } from "lucide-react";
import { api } from "../lib/api";
import { isPhone, usePlatform } from "../lib/platform";
import { UnpairedNotice } from "../components/Pairing";
import { useLoad } from "../lib/hooks";
import { fmtDuration, rangeFor, type RangeKey } from "../lib/format";
import type { Category, SiteUsage } from "../lib/types";
import { AppBadge, Bar, Card, Empty, ErrorNote, PageHeader, RangePicker } from "../components/ui";
import { DeviceParts, DevicePicker, hasSeveral, useDeviceFilter } from "../components/Devices";
import { CategoryDonut } from "../components/charts";
import { ExtensionStatus, useBrowserStatus } from "../components/ExtensionStatus";

function CategorySelect({ site, categories, onChange }: { site: SiteUsage; categories: Category[]; onChange: () => void }) {
  return (
    <select
      value={site.categoryId ?? ""}
      onChange={async (e) => {
        await api.setWebsiteCategory(site.id, e.target.value ? Number(e.target.value) : null);
        onChange();
      }}
      className="rounded-md border border-slate-200 bg-white px-2 py-1 text-sm dark:border-slate-700 dark:bg-slate-900"
      style={{ borderLeft: `4px solid ${site.color}` }}
      aria-label={`Category for ${site.domain}`}
    >
      {categories.map((c) => (
        <option key={c.id} value={c.id}>
          {c.name}
        </option>
      ))}
    </select>
  );
}

export default function Websites() {
  const [range, setRange] = useState<RangeKey>("today");
  const [query, setQuery] = useState("");
  const { from, to } = rangeFor(range);
  const [device, setDevice] = useDeviceFilter();
  const devices = useLoad(() => api.devices(from, to), [from, to]);
  const several = hasSeveral(devices.data ?? undefined);
  const sites = useLoad(() => api.websites(from, to, several ? device : undefined), [from, to, several, device], 10000);
  const cats = useLoad(() => api.categories(), []);
  const browser = useBrowserStatus();
  const phone = isPhone(usePlatform());

  const q = query.trim().toLowerCase();
  const list = (sites.data ?? []).filter(
    (s) => (s.secs > 0 || q) && (!q || `${s.domain} ${s.category}`.toLowerCase().includes(q)),
  );
  const total = list.reduce((s, x) => s + x.secs, 0);
  const max = list[0]?.secs ?? 0;

  const byCategory = Object.values(
    list.reduce<Record<string, { name: string; color: string; kind: SiteUsage["kind"]; secs: number }>>((acc, s) => {
      const c = (acc[s.category] ??= { name: s.category, color: s.color, kind: s.kind, secs: 0 });
      c.secs += s.secs;
      return acc;
    }, {}),
  ).sort((a, b) => b.secs - a.secs);

  return (
    <>
      <PageHeader
        title="Websites"
        subtitle="Time on each website while its tab was active and the browser was in front. Domains only, never page content."
        actions={
          <>
            {devices.data && <DevicePicker devices={devices.data} value={device} onChange={setDevice} />}
            <RangePicker value={range} onChange={setRange} />
          </>
        }
      />
      <ErrorNote error={sites.error ?? cats.error} />
      {phone ? (
        <p className="mb-4 text-sm text-slate-500">
          Phones don&apos;t tell apps which websites you visit, so website time comes from your computers (with the FocusTrack
          browser extension). This phone can still block websites: Settings → Website blocking on this phone.
        </p>
      ) : (
        <div className="mb-4">
          <UnpairedNotice />
          <ExtensionStatus status={browser.data} />
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <label className="flex flex-1 items-center gap-2 rounded-lg border border-slate-200 px-3 py-1.5 dark:border-slate-700">
              <Search size={15} className="text-slate-400" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search websites or categories"
                className="w-full bg-transparent text-sm outline-none"
              />
            </label>
            <span className="tabular text-sm text-slate-500">
              {list.length} sites · {fmtDuration(total)}
            </span>
          </div>
          {list.length === 0 ? (
            <Empty>{sites.loading ? "Loading…" : "No website usage in this period."}</Empty>
          ) : (
            <div>
              {/* Phones: site with its category under it, and time; no sideways scrolling. */}
              <table className="w-full table-fixed text-sm sm:table-auto">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500 dark:border-slate-800">
                    <th className="py-2 pr-3 font-medium">Website</th>
                    <th className="hidden py-2 pr-3 font-medium sm:table-cell">Category</th>
                    <th className="hidden w-[26%] py-2 pr-3 font-medium sm:table-cell">Share</th>
                    <th className="hidden py-2 pr-3 text-right font-medium sm:table-cell">Visits</th>
                    <th className="w-20 py-2 text-right font-medium sm:w-auto">Time</th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((s) => (
                    <tr key={s.id} className="border-b border-slate-100 last:border-0 dark:border-slate-800/60">
                      <td className="py-2.5 pr-3 sm:max-w-[240px]">
                        <div className="flex min-w-0 items-center gap-3">
                          <AppBadge name={s.domain} color={s.color} size={30} />
                          <div className="min-w-0">
                            <div className="truncate font-medium">{s.domain}</div>
                            <DeviceParts parts={s.devices} />
                          </div>
                        </div>
                        {cats.data && (
                          <div className="mt-1.5 pl-[42px] sm:hidden">
                            <CategorySelect site={s} categories={cats.data} onChange={sites.reload} />
                          </div>
                        )}
                      </td>
                      <td className="hidden py-2.5 pr-3 sm:table-cell">
                        {cats.data && <CategorySelect site={s} categories={cats.data} onChange={sites.reload} />}
                      </td>
                      <td className="hidden py-2.5 pr-3 sm:table-cell">
                        <div className="flex items-center gap-2">
                          <Bar value={s.secs} max={max} color={s.color} />
                          <span className="tabular w-10 text-right text-xs text-slate-500">
                            {total ? Math.round((s.secs / total) * 100) : 0}%
                          </span>
                        </div>
                      </td>
                      <td className="tabular hidden py-2.5 pr-3 text-right text-slate-500 sm:table-cell">{s.sessions}</td>
                      <td className="tabular py-2.5 text-right align-top font-medium sm:align-middle">{fmtDuration(s.secs)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
        <Card title="Website categories">
          <CategoryDonut categories={byCategory} />
        </Card>
      </div>
    </>
  );
}
