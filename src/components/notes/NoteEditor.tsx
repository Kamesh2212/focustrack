import { useEffect, useRef, useState } from "react";
import { Link2, X } from "lucide-react";
import { api } from "../../lib/api";
import { logged } from "../../lib/logged";
import { dayLabel, clock } from "../../lib/format";
import { joinTodos, splitTodos, type Todo } from "../../lib/notes";
import { studySubject } from "../../lib/session";
import type { Note } from "../../lib/types";
import { Button, cx } from "../ui";
import type { SaveState } from "../NotesPanel";
import { FOCUS_RING } from "./NoteList";

const SAVE_LABEL: Record<SaveState, string> = { saved: "Saved", saving: "Saving…", unsaved: "Editing", error: "Couldn't save" };
const NO_STUDY = ["Quick notes", "General"];

/** Autosaving editor for one note: title, text and to-dos. Keyed by note id, so switching notes saves the old one. */
export function NoteEditor({ note, notebooks, onSaved, onDelete }: {
  note: Note;
  notebooks: string[];
  onSaved: (n: Note) => void;
  onDelete: () => void;
}) {
  const initial = useRef(splitTodos(note.body));
  const [title, setTitle] = useState(note.title);
  const [text, setText] = useState(initial.current.text);
  const [todos, setTodos] = useState<Todo[]>(initial.current.todos);
  const [notebook, setNotebook] = useState(note.notebook);
  const [newTodo, setNewTodo] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [state, setState] = useState<SaveState>("saved");
  const timer = useRef<number | null>(null);
  const latest = useRef({ title, text, todos, notebook });
  latest.current = { title, text, todos, notebook };

  const write = () => {
    const l = latest.current;
    return api.updateNote(note.id, l.notebook, l.title, joinTodos(l.text, l.todos));
  };

  const save = async () => {
    // Nothing pending any more: leaving the note mustn't save it again.
    timer.current = null;
    setState("saving");
    try {
      const n = await write();
      setState("saved");
      onSaved(n);
    } catch {
      setState("error");
    }
  };

  const schedule = () => {
    setState("unsaved");
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(save, 700);
  };

  const changeTodos = (next: Todo[]) => {
    setTodos(next);
    schedule();
  };

  // Save pending edits when switching notes or leaving the page.
  useEffect(
    () => () => {
      if (timer.current) {
        window.clearTimeout(timer.current);
        write().catch(logged("Notes: save on leaving"));
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [note.id],
  );

  const addTodo = () => {
    const t = newTodo.trim();
    if (!t) return;
    setNewTodo("");
    changeTodos([...todos, { text: t, done: false }]);
  };

  return (
    <article className="flex min-h-[420px] min-w-0 flex-col gap-4 bg-surface px-6 py-8 min-[900px]:px-12">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-muted">
        <span className="flex min-w-0 items-center gap-1">
          <input
            list="ft-notebooks"
            value={notebook}
            maxLength={60}
            aria-label="Notebook"
            onChange={(e) => {
              setNotebook(e.target.value);
              schedule();
            }}
            style={{ width: `calc(${Math.max(6, Math.min(notebook.length + 1, 30))}ch + 22px)` }}
            className={cx("max-w-full shrink-0 rounded-md border border-line bg-sunken px-1.5 py-0.5 text-xs text-ink", FOCUS_RING)}
          />
          <datalist id="ft-notebooks">
            {notebooks.map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>
          <span className="whitespace-nowrap">· edited {dayLabel(note.updatedAt.slice(0, 10))} {clock(note.updatedAt)}</span>
        </span>
        <span role="status" className={cx("flex items-center gap-1.5", state === "error" && "text-distraction-ink")}>
          <span aria-hidden className={cx("size-1.5 rounded-full", state === "error" ? "bg-distraction" : "bg-ok")} />
          {SAVE_LABEL[state]}
        </span>
      </div>
      {note.sessionLabel && (
        <p className="m-0 inline-flex items-center gap-1 text-xs text-muted">
          <Link2 size={12} aria-hidden /> Written during “{note.sessionLabel}”
        </p>
      )}
      <input
        value={title}
        onChange={(e) => {
          setTitle(e.target.value);
          schedule();
        }}
        placeholder="Title"
        maxLength={200}
        aria-label="Note title"
        className={cx("w-full min-w-0 truncate border-0 bg-transparent p-0 font-display text-[32px] font-semibold text-ink placeholder:text-muted", FOCUS_RING)}
      />
      <textarea
        value={text}
        rows={10}
        onChange={(e) => {
          setText(e.target.value);
          schedule();
        }}
        placeholder="Start writing…"
        aria-label="Note text"
        className={cx("min-h-[200px] w-full flex-1 resize-none border-0 bg-transparent p-0 text-[15px] leading-[1.7] text-ink placeholder:text-muted", FOCUS_RING)}
      />
      <div className="flex flex-col gap-2.5 border-t border-line pt-4">
        <p className="m-0 text-xs text-muted">To-dos</p>
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {todos.map((t, i) => (
            <li key={i} className="flex items-center gap-2.5 text-sm">
              <label className="flex min-w-0 flex-1 items-center gap-2.5">
                <input
                  type="checkbox"
                  checked={t.done}
                  onChange={() => changeTodos(todos.map((x, j) => (j === i ? { ...x, done: !x.done } : x)))}
                  className={cx("size-[18px] shrink-0 accent-focus", FOCUS_RING)}
                />
                <span className={cx("min-w-0 break-words", t.done && "text-muted line-through")}>{t.text}</span>
              </label>
              <button
                type="button"
                onClick={() => changeTodos(todos.filter((_, j) => j !== i))}
                aria-label={`Remove to-do ${t.text}`}
                className={cx("inline-flex size-7 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-sunken hover:text-ink", FOCUS_RING)}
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
          maxLength={200}
          className={cx("h-9 w-full rounded-lg border-0 bg-transparent px-7 text-sm text-ink placeholder:text-muted", FOCUS_RING)}
        />
      </div>
      <div className="mt-auto flex flex-wrap items-center gap-2">
        {!NO_STUDY.includes(note.notebook) && <Button onClick={() => studySubject(note.notebook)}>Study {note.notebook} now</Button>}
        {confirming ? (
          <span className="flex items-center gap-2 text-sm">
            Delete this note?
            <Button
              variant="danger"
              onClick={() => {
                // Drop unsaved edits of a note that is being deleted.
                if (timer.current) window.clearTimeout(timer.current);
                timer.current = null;
                onDelete();
              }}
            >
              Delete
            </Button>
            <Button onClick={() => setConfirming(false)}>Keep</Button>
          </span>
        ) : (
          <Button variant="danger" onClick={() => setConfirming(true)}>
            Delete note
          </Button>
        )}
      </div>
    </article>
  );
}
