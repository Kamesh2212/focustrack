import { useEffect, useMemo, useRef, useState } from "react";
import { Search } from "lucide-react";
import { api } from "../lib/api";
import { daySecs, filterItems, limitFor, mergeItems, type Item, type Show } from "../lib/appsSites";
import { addDays, rangeFor, today, type RangeKey } from "../lib/format";
import { useBackToClose, useLoad } from "../lib/hooks";
import { usePhoneLayout } from "../lib/nav";
import { isPhone, usePlatform } from "../lib/platform";
import { Card, Dialog, ErrorNote, cx } from "../components/ui";
import { PageHeader } from "../components/PageHeader";
import { UnpairedNotice } from "../components/Pairing";
import { hasSeveral, useDeviceFilter } from "../components/Devices";
import { useBrowserStatus } from "../components/ExtensionStatus";
import { InsightsRange } from "../components/insights/InsightsRange";
import { CustomRow, DeviceChip, RangeChip, ShowChip } from "../components/insights/PhoneRange";
import { FilterBar } from "../components/FilterBar";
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
const PHONE_SHOW: typeof SHOW = [
  { value: "all", label: "All" },
  { value: "app", label: "Apps" },
  { value: "website", label: "Sites" },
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
  const phone = usePhoneLayout();
  // No browser extension on a phone, so no website tracking of its own.
  const noExtension = isPhone(usePlatform());
  // Phones: Back closes the limit editor and returns to the details.
  // Back closes the editor first, returning to the details, then the sheet.
  const reopen = useRef(() => {});
  const sheet = useBackToClose(() => {
    if (!editor) return setPicked(null);
    setEditor(null);
    if (picked) reopen.current();
  });
  reopen.current = sheet.show;
  const openEditor = (draft: Draft) => {
    if (phone) sheet.show();
    setEditor({ draft, key: Date.now() });
  };
  const closeEditor = () => (phone ? sheet.back() : setEditor(null));
  const pick = (key: string) => {
    if (phone) sheet.show();
    setPicked(key);
  };

  const items = useMemo(
    () => mergeItems(apps.data ?? [], sites.data ?? [], appSites.data ?? []),
    [apps.data, sites.data, appSites.data],
  );
  const list = useMemo(() => filterItems(items, show, query), [items, show, query]);
  const total = list.reduce((s, i) => s + i.secs, 0);
  // Desktop always shows one item's details; the phone's sheet only the tapped one, even once a
  // rename or new category takes it out of the search.
  const isPicked = (i: Item) => `${i.kind}:${i.id}` === picked;
  const selected = phone ? (items.find(isPicked) ?? null) : (list.find(isPicked) ?? list[0] ?? null);
  const selectedKey = selected ? `${selected.kind}:${selected.id}` : null;
  const order = (devices.data ?? []).map((d) => ({ id: d.id, name: d.name, current: d.current }));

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

  const details = selected && (
    <DetailsPanel
      key={selectedKey}
      item={selected}
      categories={cats.data}
      week={week.data && week.data.key === selectedKey ? week.data.week : null}
      limit={limit}
      order={order}
      several={several}
      onChanged={reload}
      onEditLimit={() => limit && openEditor(draftFrom(limit))}
      onAddLimit={() => openEditor({ ...emptyDraft(selected.kind), targetId: selected.id })}
    />
  );
  const editorTitle =
    editor && (limits.data ?? []).some((l) => l.targetType === editor.draft.targetType && l.targetId === editor.draft.targetId)
      ? "Edit limit"
      : "New limit";
  const limitEditor = editor && (
    <LimitEditor
      key={editor.key}
      initial={editor.draft}
      existing={limits.data ?? []}
      onCancel={closeEditor}
      onDone={() => {
        closeEditor();
        limits.reload();
      }}
    />
  );
  const search = (
    <label
      className={cx(
        "flex items-center gap-2 rounded-xl border border-line-strong bg-surface px-3.5 text-sm",
        phone ? "h-12" : "h-9 min-w-[200px] flex-1",
      )}
    >
      <Search size={15} className="shrink-0 text-muted" aria-hidden />
      <input
        aria-label="Search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search apps and sites"
        className={cx("min-w-0 flex-1 self-stretch rounded bg-transparent text-ink outline-none placeholder:text-muted", FOCUS_RING)}
      />
    </label>
  );

  return (
    <div className={cx("flex flex-col", phone ? "gap-3" : "gap-5")}>
      <PageHeader title="Apps & sites" phoneOnly className="" />
      {phone ? (
        <header className="flex flex-col gap-3">
          <FilterBar below={<CustomRow range={range} custom={custom} onCustom={setCustom} />}>
            <RangeChip range={range} onRange={setRange} />
            <DeviceChip devices={devices.data ?? undefined} device={device} onDevice={setDevice} />
            <ShowChip label="Show" value={show} options={PHONE_SHOW} onChange={setShow} />
          </FilterBar>
          {search}
        </header>
      ) : (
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
          {search}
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
      )}
      <ErrorNote error={apps.error ?? sites.error ?? cats.error ?? limits.error ?? appSites.error} />

      {!noExtension && (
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
            onSelect={pick}
            categories={cats.data}
            onChanged={reload}
            order={order}
            bars={several}
            empty={empty}
          />
        </div>
        {!phone && details && <div className="min-w-0 min-[1100px]:col-span-4">{details}</div>}
        {!phone && editor && (
          <div ref={editorRef} className="min-w-0 min-[1100px]:col-span-12">
            <Card title={editorTitle}>{limitEditor}</Card>
          </div>
        )}
      </div>

      {noExtension && (
        <p className="rounded-[18px] bg-sunken px-3.5 py-3 text-[13px] text-muted">
          Phones don&apos;t tell apps which websites you visit, so website time comes from your computers (with the FocusTrack
          browser extension). This phone can still block websites: Settings → Website blocking on this phone.
        </p>
      )}

      {/* One sheet: the details, or the limit editor over them. */}
      {phone && (editor || selected) && (
        <Dialog
          key={editor ? "editor" : "details"}
          full={!!editor}
          title={editor ? editorTitle : selected!.name}
          onClose={() => (phone ? sheet.back() : setPicked(null))}
        >
          {editor ? limitEditor : details}
        </Dialog>
      )}
    </div>
  );
}
