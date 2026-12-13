import { useEffect, useMemo, useRef, useState } from "react";
import { Search } from "lucide-react";
import { api } from "../lib/api";
import { daySecs, filterItems, limitFor, mergeItems, type Show } from "../lib/appsSites";
import { addDays, rangeFor, today, type RangeKey } from "../lib/format";
import { useLoad } from "../lib/hooks";
import { isPhone, usePlatform } from "../lib/platform";
import { Card, ErrorNote, cx } from "../components/ui";
import { PageHeader } from "../components/PageHeader";
import { UnpairedNotice } from "../components/Pairing";
import { hasSeveral, useDeviceFilter } from "../components/Devices";
import { useBrowserStatus } from "../components/ExtensionStatus";
import { InsightsRange } from "../components/insights/InsightsRange";
import { FOCUS_RING } from "../components/insights/shared";
import { LimitEditor } from "../components/limits/LimitEditor";
import { draftFrom, emptyDraft, type Draft } from "../components/limits/limit";
import { DetailsPanel, type Week } from "../components/apps/DetailsPanel";
import { ExtensionStrip } from "../components/apps/ExtensionStrip";
import { ItemList } from "../components/apps/ItemList";

const SHOW: { value: Show; label: string }[] = [
  { value: "all", label: "Everything" },
  { value: "app", label: "Apps" },
  { value: "website", label: "Websites" },
];

/** Insights › Apps & sites: one list of apps and websites with a details panel for the selected one. */
export default function AppsSites() {
  const [range, setRange] = useState<RangeKey>("today");
  const [custom, setCustom] = useState(rangeFor("7d"));
  const { from, to } = rangeFor(range, custom);
  const [show, setShow] = useState<Show>("all");
  const [query, setQuery] = useState("");
  const [device, setDevice] = useDeviceFilter();
  const [picked, setPicked] = useState<string | null>(null);
  const [editor, setEditor] = useState<{ draft: Draft; key: number } | null>(null);
  const editorRef = useRef<HTMLDivElement>(null);

  const devices = useLoad(() => api.devices(from, to), [from, to]);
  const several = hasSeveral(devices.data ?? undefined);
  // With several devices: one row per app across platforms, each device's part in it (#63).
  const appOpts = several ? { combine: true, device } : {};
  const siteDevice = several ? device : undefined;
  const apps = useLoad(() => api.apps(from, to, appOpts), [from, to, several, device], 10000);
  const sites = useLoad(() => api.websites(from, to, siteDevice), [from, to, several, device], 10000);
  const cats = useLoad(() => api.categories(), []);
  const limits = useLoad(() => api.limits(), [], 15000);
  const appSites = useLoad(() => api.appSites(), []);
  const browser = useBrowserStatus();
  const phone = isPhone(usePlatform());

  const items = useMemo(
    () => mergeItems(apps.data ?? [], sites.data ?? [], appSites.data ?? []),
    [apps.data, sites.data, appSites.data],
  );
  const list = useMemo(() => filterItems(items, show, query), [items, show, query]);
  const total = list.reduce((s, i) => s + i.secs, 0);
  const selected = list.find((i) => `${i.kind}:${i.id}` === picked) ?? list[0] ?? null;
  const selectedKey = selected ? `${selected.kind}:${selected.id}` : null;
  const order = (devices.data ?? []).map((d) => ({ id: d.id, name: d.name }));

  // The last seven single days of the selection.
  const week = useLoad<{ key: string; week: Week } | null>(async () => {
    if (!selected || !selectedKey) return null;
    const days = Array.from({ length: 7 }, (_, i) => addDays(today(), i - 6));
    const rows = await Promise.all(
      days.map((d) => Promise.all([api.apps(d, d, appOpts), api.websites(d, d, siteDevice)])),
    );
    return { key: selectedKey, week: { days, secs: rows.map(([a, s]) => daySecs(selected, a, s)) } };
  }, [selectedKey, several, device]);

  useEffect(() => {
    if (editor) editorRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [editor]);

  const q = query.trim();
  const loading = (apps.loading && !apps.data) || (sites.loading && !sites.data);
  const empty = loading ? "Loading…" : q ? `Nothing matches “${q}”.` : "No app or website usage in this period.";
  const limit = selected ? limitFor(selected, limits.data ?? []) : null;
  const reload = () => {
    apps.reload();
    sites.reload();
  };

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Apps & sites" phoneOnly className="" />
      <header className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div role="group" aria-label="Show" className="flex gap-1 rounded-full bg-surface p-1">
          {SHOW.map((o) => (
            <button
              key={o.value}
              type="button"
              aria-pressed={o.value === show}
              onClick={() => setShow(o.value)}
              className={cx(
                "h-8 whitespace-nowrap rounded-full px-3 text-xs transition-colors",
                FOCUS_RING,
                o.value === show ? "bg-focus-soft font-semibold text-focus-ink" : "text-muted hover:text-ink",
              )}
            >
              {o.label}
            </button>
          ))}
        </div>
        <label className="flex h-9 min-w-[200px] flex-1 items-center gap-2 rounded-xl border border-line-strong bg-surface px-3.5 text-sm">
          <Search size={15} className="shrink-0 text-muted" aria-hidden />
          <input
            aria-label="Search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search apps and sites"
            className={cx("min-w-0 flex-1 rounded bg-transparent text-ink outline-none placeholder:text-muted", FOCUS_RING)}
          />
        </label>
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
      <ErrorNote error={apps.error ?? sites.error ?? cats.error ?? limits.error ?? appSites.error} />

      {phone ? (
        <p className="text-sm text-muted">
          Phones don&apos;t tell apps which websites you visit, so website time comes from your computers (with the FocusTrack
          browser extension). This phone can still block websites: Settings → Website blocking on this phone.
        </p>
      ) : (
        <div>
          <UnpairedNotice />
          <ExtensionStrip status={browser.data} />
        </div>
      )}

      <div className="grid grid-cols-1 items-start gap-5 min-[1100px]:grid-cols-12">
        <div className="min-w-0 min-[1100px]:col-span-8">
          <ItemList
            items={list}
            total={total}
            selectedKey={selectedKey}
            onSelect={setPicked}
            categories={cats.data}
            onChanged={reload}
            order={order}
            bars={several}
            empty={empty}
          />
        </div>
        {selected && (
          <div className="min-w-0 min-[1100px]:col-span-4">
            <DetailsPanel
              key={selectedKey}
              item={selected}
              categories={cats.data}
              week={week.data && week.data.key === selectedKey ? week.data.week : null}
              limit={limit}
              order={order}
              several={several}
              onChanged={reload}
              onEditLimit={() => limit && setEditor({ key: Date.now(), draft: draftFrom(limit) })}
              onAddLimit={() => setEditor({ key: Date.now(), draft: { ...emptyDraft(selected.kind), targetId: selected.id } })}
            />
          </div>
        )}
        {editor && (
          <div ref={editorRef} className="min-w-0 min-[1100px]:col-span-12">
            <Card
              title={
                (limits.data ?? []).some((l) => l.targetType === editor.draft.targetType && l.targetId === editor.draft.targetId)
                  ? "Edit limit"
                  : "New limit"
              }
            >
              <LimitEditor
                key={editor.key}
                initial={editor.draft}
                existing={limits.data ?? []}
                onCancel={() => setEditor(null)}
                onDone={() => {
                  setEditor(null);
                  limits.reload();
                }}
              />
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}
