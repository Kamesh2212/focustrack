import { fmtDuration } from "../../lib/format";
import { whereText, type Item } from "../../lib/appsSites";
import { usePhoneLayout } from "../../lib/nav";
import type { Category, DeviceSecs } from "../../lib/types";
import { AppBadge, Card, Empty, cx } from "../ui";
import { CategorySelect } from "./CategorySelect";
import { FOCUS_RING } from "../insights/shared";

/** Segment colours by device order. */
export const DEVICE_COLORS = ["#8B8CFF", "#5F61C9", "#3A4058"];

export function deviceColor(index: number): string {
  return DEVICE_COLORS[index % DEVICE_COLORS.length];
}

/** The device order, which fixes each one's colour. */
export interface DeviceOrder {
  id: string;
  name: string;
  /** The device this is running on. */
  current: boolean;
}

export function deviceIndex(order: DeviceOrder[], part: DeviceSecs, position: number): number {
  const i = order.findIndex((d) => d.id === part.id);
  return i >= 0 ? i : position;
}

function DeviceBar({ item, order, className }: { item: Item; order: DeviceOrder[]; className?: string }) {
  const parts = item.devices.filter((d) => d.secs > 0);
  return (
    <span
      role="img"
      aria-label={`By device: ${parts.map((d) => `${d.name} ${fmtDuration(d.secs)}`).join(", ")}`}
      className={cx("flex h-1.5 min-w-0 gap-0.5 overflow-hidden rounded-[3px]", className)}
    >
      {parts.map((d, i) => (
        <span key={d.id} style={{ flex: d.secs, background: deviceColor(deviceIndex(order, d, i)) }} />
      ))}
    </span>
  );
}

function ItemRow({
  item,
  selected,
  onSelect,
  categories,
  onChanged,
  bars,
  order,
}: {
  item: Item;
  selected: boolean;
  onSelect: () => void;
  categories: Category[] | null;
  onChanged: () => void;
  bars: boolean;
  order: DeviceOrder[];
}) {
  return (
    <li
      className={cx(
        "grid items-center gap-x-3 gap-y-2 rounded-xl px-3.5 py-2.5",
        // Phones: badge, name and time; the category and device bar go under the name.
        "grid-cols-[34px_minmax(0,1fr)_auto]",
        bars ? "sm:grid-cols-[34px_minmax(0,1fr)_124px_96px_60px]" : "sm:grid-cols-[34px_minmax(0,1fr)_124px_60px]",
        selected ? "bg-focus-soft" : "hover:bg-sunken",
      )}
    >
      <AppBadge name={item.name} color={item.color} size={34} />
      <button
        type="button"
        onClick={onSelect}
        aria-current={selected ? "true" : undefined}
        className={cx("min-w-0 rounded-md text-left", FOCUS_RING)}
      >
        <span className="block truncate text-sm">{item.name}</span>
        <span className="block truncate text-[11px] text-muted">{item.sub}</span>
      </button>
      <span className="tabular text-right text-sm sm:order-last">{fmtDuration(item.secs)}</span>
      <div className="col-span-2 col-start-2 flex min-w-0 items-center gap-3 sm:contents">
        {categories ? (
          <CategorySelect item={item} categories={categories} onChange={onChanged} className="w-[124px] max-w-full sm:w-full" />
        ) : (
          <span />
        )}
        {bars && <DeviceBar item={item} order={order} className="min-w-[60px] flex-1" />}
      </div>
    </li>
  );
}

/** A phone row: the whole row opens the details; category and device split are there. */
function PhoneRow({ item, onSelect, order }: { item: Item; onSelect: () => void; order: DeviceOrder[] }) {
  return (
    <li>
      <button type="button" onClick={onSelect} className={cx("flex min-h-[52px] w-full items-center gap-3 rounded-xl text-left", FOCUS_RING)}>
        <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: item.color }} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm">{item.name}</span>
          <span className="block truncate text-xs text-muted">{whereText(item, order)}</span>
        </span>
        <span className="tabular shrink-0 text-[13px] text-muted">{fmtDuration(item.secs)}</span>
      </button>
    </li>
  );
}

/** The one list of apps and websites. */
export function ItemList({
  items,
  total,
  selectedKey,
  onSelect,
  categories,
  onChanged,
  order,
  bars,
  empty,
}: {
  items: Item[];
  total: number;
  selectedKey: string | null;
  onSelect: (key: string) => void;
  categories: Category[] | null;
  onChanged: () => void;
  /** Devices in display order. */
  order: DeviceOrder[];
  /** Several devices: show each row's split. */
  bars: boolean;
  /** What to say when there are no rows. */
  empty: string;
}) {
  const phone = usePhoneLayout();
  const count = `${items.length} ${items.length === 1 ? "item" : "items"} · ${fmtDuration(total)}`;
  if (phone) {
    return (
      <Card compact>
        <h2 className="sr-only">All apps and sites</h2>
        <p className="tabular mb-1 text-[11px] uppercase tracking-wider text-muted">{count}</p>
        {items.length === 0 ? (
          <Empty>{empty}</Empty>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {items.map((i) => (
              <PhoneRow key={`${i.kind}:${i.id}`} item={i} order={order} onSelect={() => onSelect(`${i.kind}:${i.id}`)} />
            ))}
          </ul>
        )}
      </Card>
    );
  }
  return (
    <Card className="p-2 pb-3">
      <h2 className="sr-only">All apps and sites</h2>
      <div
        className={cx(
          "grid gap-x-3 px-3.5 py-3 text-[11px] uppercase tracking-wider text-muted",
          bars ? "grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[34px_minmax(0,1fr)_124px_96px_60px]" : "grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[34px_minmax(0,1fr)_124px_60px]",
        )}
      >
        <span className="tabular sm:col-span-2">{count}</span>
        <span className="hidden sm:block">Category</span>
        {bars && <span className="hidden sm:block">By device</span>}
        <span className="hidden text-right sm:block">Time</span>
      </div>
      {items.length === 0 ? (
        <Empty>{empty}</Empty>
      ) : (
        <ul>
          {items.map((i) => {
            const key = `${i.kind}:${i.id}`;
            return (
              <ItemRow
                key={key}
                item={i}
                selected={key === selectedKey}
                onSelect={() => onSelect(key)}
                categories={categories}
                onChanged={onChanged}
                bars={bars}
                order={order}
              />
            );
          })}
        </ul>
      )}
      {bars && items.length > 0 && (
        <p className="mx-3.5 mt-3 text-[11px] text-muted">
          Bars: {order.map((d) => d.name).join(", ")}. Select a row for its details.
        </p>
      )}
    </Card>
  );
}
