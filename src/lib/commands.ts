/** One entry in the Ctrl K palette (#111): a page, an app or site, or an action. */
export interface Command {
  id: string;
  label: string;
  /** Where it leads, or "action": shown on the right. */
  hint: string;
  /** Only listed once something is typed (apps and sites: there are many). */
  searchOnly?: boolean;
  run: () => void | Promise<void>;
}

/**
 * The commands that match what was typed, best first: every word must appear
 * in the label or hint; labels that start with the text come first, then
 * labels that contain it, then the rest, each in their original order.
 */
export function matchCommands(all: Command[], query: string, max = 8): Command[] {
  const q = query.trim().toLowerCase();
  if (!q) return all.filter((c) => !c.searchOnly).slice(0, max);
  const words = q.split(/\s+/);
  const rank = (c: Command) => {
    const label = c.label.toLowerCase();
    return label.startsWith(q) ? 0 : label.includes(q) ? 1 : 2;
  };
  return all
    .filter((c) => {
      const text = `${c.label} ${c.hint}`.toLowerCase();
      return words.every((w) => text.includes(w));
    })
    .map((c, i) => ({ c, i, r: rank(c) }))
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .slice(0, max)
    .map((x) => x.c);
}

const PALETTE_EVENT = "ft-palette";

/** Opens the Ctrl K palette, for a button that does what the shortcut does. */
export function openPalette() {
  window.dispatchEvent(new Event(PALETTE_EVENT));
}

/** Calls `open` whenever something asks for the palette. */
export function onPaletteRequest(open: () => void): () => void {
  window.addEventListener(PALETTE_EVENT, open);
  return () => window.removeEventListener(PALETTE_EVENT, open);
}
