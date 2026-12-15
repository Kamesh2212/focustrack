import { useMemo, useState } from "react";
import { Download, Search } from "lucide-react";
import { api } from "../lib/api";
import { useLoad } from "../lib/hooks";
import { rangeFor, type RangeKey } from "../lib/format";
import { categoriesOf, groupByDay, hourBounds } from "../lib/timeline";
import { usePhoneLayout } from "../lib/nav";
import type { HistoryKind } from "../lib/types";
import { Button, Card, Empty, ErrorNote, cx } from "../components/ui";
import { PageHeader } from "../components/PageHeader";
import { InsightsRange } from "../components/insights/InsightsRange";
import { CustomRow, RangeChip, ShowChip } from "../components/insights/PhoneRange";
import { FilterBar } from "../components/FilterBar";
import { FOCUS_RING } from "../components/insights/shared";
import { WeekLanes } from "../components/timeline/WeekLanes";
import { DayList } from "../components/timeline/DayList";

const KINDS: { value: HistoryKind; label: string }[] = [
  { value: "apps", label: "Apps" },
  { value: "websites", label: "Websites" },
];
const CONTROL = "rounded-xl border border-line-strong bg-surface text-sm text-ink";
const LIMIT = 500;

/** Insights › Timeline: the week as day lanes, and the selected day's sessions. */
export default function History() {
  const phone = usePhoneLayout();
  const [range, setRange] = useState<RangeKey>("7d");
  const [custom, setCustom] = useState(rangeFor("7d"));
  const { from, to } = rangeFor(range, custom);
  const [kind, setKind] = useState<HistoryKind>("apps");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const { data, error, loading } = useLoad(() => api.history(from, to, query, kind), [from, to, query, kind]);

  const categories = useMemo(() => categoriesOf(data ?? []), [data]);
  const cat = categories.includes(category) ? category : "";
  const shown = useMemo(() => (data ?? []).filter((r) => !cat || r.category === cat), [data, cat]);
  const days = useMemo(() => groupByDay(shown), [shown]);
  const bounds = useMemo(() => hourBounds(shown), [shown]);
  const selected = days.find(([d]) => d === picked) ?? days[0];

  const exportCsv = async () => {
    try {
      setNotice(`Exported to ${await api.exportCsv(from, to, query, kind)}`);
    } catch (e) {
      setNotice(`Export failed: ${e}`);
    }
  };

  const kinds = (
    <div role="group" aria-label="Show" className="flex gap-1 rounded-full bg-surface p-1">
      {KINDS.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === kind}
          onClick={() => setKind(o.value)}
          className={cx(
            "h-8 whitespace-nowrap rounded-full px-3 text-xs transition-colors",
            FOCUS_RING,
            o.value === kind ? "bg-focus-soft font-semibold text-focus-ink" : "text-muted hover:text-ink",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
  const categoryOptions = (
    <>
      <option value="">All categories</option>
      {categories.map((c) => (
        <option key={c} value={c}>
          {c}
        </option>
      ))}
    </>
  );
  const nameInput = (
    <>
      <Search size={15} className="shrink-0 text-muted" aria-hidden />
      <input
        aria-label="Filter by name"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Filter by name"
        className={cx("min-w-0 flex-1 rounded bg-transparent outline-none placeholder:text-muted", phone && "h-full", FOCUS_RING)}
      />
    </>
  );
  // On phones the category picker sits at the right end of the name field.
  const search = phone ? (
    <label className={cx(CONTROL, "flex h-12 items-center gap-2 pl-3.5 pr-1.5")}>
      {nameInput}
      <select
        aria-label="Category"
        value={cat}
        onChange={(e) => setCategory(e.target.value)}
        className={cx("h-11 min-w-0 max-w-[45%] shrink-0 truncate rounded-lg border-l border-line bg-transparent pl-2 text-xs text-muted", FOCUS_RING)}
      >
        {categoryOptions}
      </select>
    </label>
  ) : (
    <label className={cx(CONTROL, "flex h-9 min-w-[180px] flex-1 items-center gap-2 px-3.5")}>{nameInput}</label>
  );
  const categoryPicker = (
    <select aria-label="Category" value={cat} onChange={(e) => setCategory(e.target.value)} className={cx(CONTROL, "h-9 min-w-0 max-w-full px-3", FOCUS_RING)}>
      {categoryOptions}
    </select>
  );
  const ranges = <InsightsRange range={range} onRange={setRange} custom={custom} onCustom={setCustom} devices={undefined} device="" onDevice={() => {}} />;
  const exportButton = (
    <Button onClick={exportCsv}>
      <Download size={15} aria-hidden /> Export CSV
    </Button>
  );
  const exportIcon = (
    <button
      type="button"
      aria-label="Export CSV"
      onClick={exportCsv}
      className={cx("inline-flex h-11 w-11 items-center justify-center rounded-xl border border-line-strong text-ink hover:bg-sunken", FOCUS_RING)}
    >
      <Download size={18} aria-hidden />
    </button>
  );

  return (
    <div className={cx("flex flex-col", phone ? "gap-3" : "gap-5")}>
      <PageHeader title="Timeline" phoneOnly className="" actions={exportIcon} />
      {phone ? (
        <div className="flex flex-col gap-3">
          <FilterBar below={<CustomRow range={range} custom={custom} onCustom={setCustom} />}>
            <RangeChip range={range} onRange={setRange} />
            <ShowChip label="Show" value={kind} options={KINDS} onChange={setKind} />
          </FilterBar>
          {search}
        </div>
      ) : (
        <header className="flex flex-wrap items-center gap-x-4 gap-y-3">
          {kinds}
          {search}
          {categoryPicker}
          {ranges}
          {exportButton}
        </header>
      )}
      <ErrorNote error={error} />
      {notice && (
        <div role="status" className="break-words rounded-2xl bg-focus-soft px-4 py-3 text-sm text-focus-ink">
          {notice}
        </div>
      )}

      {!selected ? (
        <Card>
          <Empty>{loading ? "Loading…" : "No sessions match these filters."}</Empty>
        </Card>
      ) : (
        <>
          <WeekLanes days={days} bounds={bounds} selected={selected[0]} onSelect={setPicked} />
          <DayList day={selected[0]} rows={selected[1]} />
          {data && data.length >= LIMIT && (
            <p className="text-center text-xs text-muted">Showing the latest {LIMIT} sessions. Narrow the dates to see more.</p>
          )}
        </>
      )}
    </div>
  );
}
