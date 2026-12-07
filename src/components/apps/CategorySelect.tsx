import { api } from "../../lib/api";
import type { Item } from "../../lib/appsSites";
import type { Category } from "../../lib/types";
import { cx } from "../ui";
import { FOCUS_RING } from "../insights/shared";

/** Changes the category of an app (on every platform) or a website, then calls `onChange`. */
export function CategorySelect({
  item,
  categories,
  onChange,
  className,
}: {
  item: Item;
  categories: Category[];
  onChange: () => void;
  className?: string;
}) {
  return (
    <select
      value={item.categoryId ?? ""}
      onChange={async (e) => {
        const id = e.target.value ? Number(e.target.value) : null;
        // The same app on every platform gets the category.
        if (item.kind === "app") for (const appId of item.ids) await api.setAppCategory(appId, id);
        else await api.setWebsiteCategory(item.id, id);
        onChange();
      }}
      aria-label={`Category for ${item.name}`}
      style={{ borderLeft: `4px solid ${item.color}` }}
      className={cx("h-8 min-w-0 rounded-[10px] border border-line-strong bg-sunken px-2 text-xs text-ink", FOCUS_RING, className)}
    >
      {categories.map((c) => (
        <option key={c.id} value={c.id}>
          {c.name}
        </option>
      ))}
    </select>
  );
}
