import { Plus } from "lucide-react";
import { dayLabel } from "../../lib/format";
import { previewOf, splitTodos, todoMeta } from "../../lib/notes";
import type { Note } from "../../lib/types";
import { cx } from "../ui";

export const FOCUS_RING = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";

/** The middle pane: search, "+" and one card per note. */
export function NoteList({ notes, selected, notebook, search, onSearch, onSelect, onCreate }: {
  notes: Note[];
  selected: number | null;
  /** The picked notebook; null is All notes. */
  notebook: string | null;
  search: string;
  onSearch: (q: string) => void;
  onSelect: (id: number) => void;
  onCreate: () => void;
}) {
  return (
    <section
      aria-label={`Notes in ${notebook ?? "all notebooks"}`}
      className="flex w-full min-w-0 shrink-0 grow flex-col gap-2 border-t border-line bg-surface p-4 min-[900px]:w-[300px] min-[900px]:grow-0 min-[900px]:border-l min-[900px]:border-t-0"
    >
      <div className="flex items-center gap-2">
        <input
          type="search"
          value={search}
          onChange={(e) => onSearch(e.target.value)}
          placeholder="Search notes"
          aria-label="Search notes"
          className={cx("h-9 min-w-0 flex-1 rounded-[10px] border border-line-strong bg-sunken px-3 text-sm text-ink placeholder:text-muted", FOCUS_RING)}
        />
        <button
          type="button"
          onClick={onCreate}
          aria-label="New note"
          className={cx("inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-line-strong text-ink hover:bg-sunken", FOCUS_RING)}
        >
          <Plus size={16} aria-hidden />
        </button>
      </div>
      {notes.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted">{search.trim() ? `No notes match “${search.trim()}”.` : "No notes yet."}</p>
      ) : (
        <ul className="flex min-h-0 flex-col gap-1 overflow-y-auto">
          {notes.map((n) => {
            const on = n.id === selected;
            const meta = [notebook === null ? n.notebook : null, dayLabel(n.updatedAt.slice(0, 10)), todoMeta(splitTodos(n.body).todos) || null]
              .filter(Boolean)
              .join(" · ");
            return (
              <li key={n.id}>
                <button
                  type="button"
                  onClick={() => onSelect(n.id)}
                  aria-current={on ? "true" : undefined}
                  className={cx(
                    "flex w-full min-w-0 flex-col items-start gap-1 rounded-xl border p-3 text-left text-ink",
                    on ? "border-focus/40 bg-focus-soft" : "border-transparent hover:bg-sunken",
                    FOCUS_RING,
                  )}
                >
                  <span className="w-full truncate text-sm font-medium">{n.title || n.body.split("\n")[0] || "Untitled"}</span>
                  <span className="w-full truncate text-xs text-muted">{previewOf(n.body)}</span>
                  <span className="w-full truncate text-[11px] text-muted">{meta}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
