// Which dashboard sections show, in which order; saved as JSON in the settings.

export type WidgetId = "overview" | "devices" | "goals" | "focus" | "week" | "categories" | "apps" | "websites" | "productivity" | "hourly" | "limits" | "notes" | "insights";

export const WIDGETS: { id: WidgetId; title: string; wide?: boolean }[] = [
  { id: "overview", title: "Screen time overview", wide: true },
  { id: "devices", title: "Devices" },
  { id: "goals", title: "Today's goals" },
  { id: "focus", title: "Focus session" },
  { id: "week", title: "Last 7 days" },
  { id: "apps", title: "Application usage" },
  { id: "websites", title: "Website usage" },
  { id: "productivity", title: "Daily productivity summary" },
  { id: "limits", title: "Usage limits" },
  { id: "notes", title: "Quick note" },
  { id: "insights", title: "Insights" },
  { id: "categories", title: "Categories" },
  { id: "hourly", title: "Activity by hour" },
];

export type Layout = { id: WidgetId; visible: boolean }[];

/** The saved layout, with sections it doesn't know dropped and new ones added (shown). */
export function parseLayout(raw: string): Layout {
  const known = new Set(WIDGETS.map((w) => w.id));
  let saved: Layout = [];
  try {
    const v = JSON.parse(raw || "[]");
    if (Array.isArray(v)) saved = v.filter((x) => x && known.has(x.id)).map((x) => ({ id: x.id, visible: !!x.visible }));
  } catch {
    saved = [];
  }
  for (const w of WIDGETS) if (!saved.some((x) => x.id === w.id)) saved.push({ id: w.id, visible: true });
  return saved;
}

/** Moves the item with `id` to position `to`. */
export function moveTo(list: Layout, id: string, to: number): Layout {
  const from = list.findIndex((x) => x.id === id);
  if (from < 0 || to < 0 || to >= list.length || from === to) return list;
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}
