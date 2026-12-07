import { useState } from "react";
import { api } from "../../lib/api";
import { limitText, type Item } from "../../lib/appsSites";
import { fmtDuration, weekdayShort } from "../../lib/format";
import { openPage } from "../../lib/nav";
import type { Category, LimitStatus } from "../../lib/types";
import { AppBadge, Button, ErrorNote, cx } from "../ui";
import { barPx, FOCUS_RING } from "../insights/shared";
import { CategorySelect } from "./CategorySelect";
import { deviceColor, deviceIndex, type DeviceOrder } from "./ItemList";

/** The last seven days of one item, oldest first, today last. */
export interface Week {
  days: string[];
  secs: number[];
}

function WeekChart({ item, week }: { item: Item; week: Week }) {
  const max = Math.max(...week.secs);
  const todayColor = item.catKind === "distracting" ? "bg-distraction" : "bg-focus";
  return (
    <div>
      <p className="mb-2 text-xs text-muted">Last 7 days</p>
      <div role="img" aria-label={`${item.name} per day, last 7 days`} className="flex h-[70px] items-end gap-1.5">
        {week.secs.map((s, i) => (
          <div
            key={week.days[i]}
            title={`${weekdayShort(week.days[i])} ${fmtDuration(s)}`}
            style={{ height: barPx(s, max, 66) }}
            className={cx("flex-1 rounded-[5px]", i === week.secs.length - 1 ? todayColor : "bg-neutral")}
          />
        ))}
      </div>
    </div>
  );
}

function RenameField({ item, onDone }: { item: Item; onDone: () => void }) {
  const [name, setName] = useState(item.name);
  const [error, setError] = useState<string | null>(null);
  const clean = name.trim();
  const rename = async () => {
    setError(null);
    try {
      for (const id of item.ids) await api.renameApp(id, clean);
      onDone();
    } catch (e) {
      setError(String(e));
    }
  };
  return (
    <div className="flex flex-col gap-2">
      <ErrorNote error={error} />
      <label htmlFor="appname" className="text-xs text-muted">
        Name shown in FocusTrack
      </label>
      <div className="flex gap-2">
        <input
          id="appname"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && clean && clean !== item.name && rename()}
          className={cx("h-8 min-w-0 flex-1 rounded-[10px] border border-line-strong bg-sunken px-2.5 text-sm text-ink", FOCUS_RING)}
        />
        <Button onClick={rename} disabled={!clean || clean === item.name}>
          Rename
        </Button>
      </div>
      <p className="text-[11px] text-muted">Replaces the program&apos;s own description everywhere in FocusTrack.</p>
    </div>
  );
}

/** The selected app or website: rename, category, per-device time, last 7 days and its limit. */
export function DetailsPanel({
  item,
  categories,
  week,
  limit,
  order,
  several,
  onChanged,
  onEditLimit,
  onAddLimit,
}: {
  item: Item;
  categories: Category[] | null;
  week: Week | null;
  limit: LimitStatus | null;
  order: DeviceOrder[];
  several: boolean;
  onChanged: () => void;
  onEditLimit: () => void;
  onAddLimit: () => void;
}) {
  return (
    <aside aria-label={`${item.name} details`} className="flex min-w-0 flex-col gap-3.5 rounded-3xl border border-line bg-surface p-[22px]">
      <div className="flex items-center gap-3">
        <AppBadge name={item.name} color={item.color} size={44} />
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-display text-base font-semibold">{item.name}</h2>
          <p className="truncate text-xs text-muted">{item.kind === "app" ? `${item.sub} · application` : item.sub}</p>
        </div>
      </div>

      {item.kind === "app" ? (
        <RenameField item={item} onDone={onChanged} />
      ) : (
        <p className="text-[11px] text-muted">Websites keep their domain.</p>
      )}

      {categories && (
        <div>
          <label className="flex items-center gap-2 text-xs text-muted">
            Category
            <CategorySelect item={item} categories={categories} onChange={onChanged} className="h-8 flex-1" />
          </label>
          <p className="mt-1.5 text-[11px] text-muted">Changing it re-sorts all past time too.</p>
        </div>
      )}

      {several && item.devices.length > 0 && (
        <ul className="grid grid-cols-[repeat(auto-fit,minmax(84px,1fr))] gap-2 text-center">
          {item.devices.map((d, i) => (
            <li key={d.id} className="min-w-0 rounded-xl bg-sunken p-2.5">
              <p className="tabular font-semibold">{fmtDuration(d.secs)}</p>
              <p className="mt-0.5 flex items-center justify-center gap-1 text-[11px] text-muted">
                <span aria-hidden className="h-2 w-2 shrink-0 rounded-full" style={{ background: deviceColor(deviceIndex(order, d, i)) }} />
                <span className="truncate">{d.name}</span>
              </p>
            </li>
          ))}
        </ul>
      )}

      {week && <WeekChart item={item} week={week} />}

      <div
        className={cx(
          "rounded-xl p-3 text-[13px]",
          limit ? "bg-distraction-soft text-distraction-ink" : "bg-sunken text-muted",
        )}
      >
        {limit ? limitText(limit, fmtDuration) : "No limit on this yet."}
      </div>
      <div className="flex flex-wrap gap-2 [&>button]:flex-1">
        {limit ? <Button onClick={onEditLimit}>Edit limit</Button> : <Button onClick={onAddLimit}>Add a limit</Button>}
        <Button onClick={() => openPage("blocking")}>Add to a profile</Button>
      </div>
    </aside>
  );
}
