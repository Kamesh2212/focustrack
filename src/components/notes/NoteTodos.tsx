import { X } from "lucide-react";
import { usePhoneLayout } from "../../lib/nav";
import { cx } from "../ui";
import { FOCUS_RING } from "./NoteList";
import type { NoteDraft } from "./useNoteDraft";

/** A note's to-dos: tick, remove and add. */
export function NoteTodos({ draft }: { draft: NoteDraft }) {
  const phone = usePhoneLayout();
  const { todos, changeTodos, newTodo, setNewTodo, addTodo } = draft;
  return (
    <>
      <ul className={cx("m-0 flex list-none flex-col p-0", phone ? "gap-1" : "gap-2")}>
        {todos.map((t, i) => (
          <li key={i} className="flex items-center gap-2.5 text-sm">
            <label className={cx("flex min-w-0 flex-1 items-center", phone ? "min-h-11 gap-3" : "gap-2.5")}>
              <input
                type="checkbox"
                checked={t.done}
                onChange={() => changeTodos(todos.map((x, j) => (j === i ? { ...x, done: !x.done } : x)))}
                className={cx("size-[18px] shrink-0 accent-focus", FOCUS_RING)}
              />
              <span className={cx("min-w-0 break-words", phone && "[overflow-wrap:anywhere]", t.done && "text-muted line-through")}>{t.text}</span>
            </label>
            <button
              type="button"
              onClick={() => changeTodos(todos.filter((_, j) => j !== i))}
              aria-label={`Remove to-do ${t.text}`}
              className={cx("inline-flex shrink-0 items-center justify-center rounded-lg text-muted hover:bg-sunken hover:text-ink", phone ? "size-11" : "size-7", FOCUS_RING)}
            >
              <X size={14} aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      <input
        value={newTodo}
        onChange={(e) => setNewTodo(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            addTodo();
          }
        }}
        placeholder="+ Add a to-do"
        aria-label="New to-do"
        enterKeyHint="done"
        maxLength={200}
        className={cx("w-full rounded-lg border-0 bg-transparent text-sm text-ink placeholder:text-muted", phone ? "h-11 px-0" : "h-9 px-7", FOCUS_RING)}
      />
    </>
  );
}
