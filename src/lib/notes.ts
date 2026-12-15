/** A to-do kept in a note's body as a `- [ ] text` or `- [x] text` line. */
export type Todo = { text: string; done: boolean };

const TODO_LINE = /^- \[( |x|X)\] (.*)$/;

/** Splits a note body into its text and its to-do lines (wherever they are). */
export function splitTodos(body: string): { text: string; todos: Todo[] } {
  const todos: Todo[] = [];
  const rest: string[] = [];
  for (const line of body.split("\n")) {
    const m = TODO_LINE.exec(line.replace(/\r$/, ""));
    if (m) todos.push({ text: m[2], done: m[1] !== " " });
    else rest.push(line);
  }
  return { text: rest.join("\n").replace(/\s+$/, ""), todos };
}

/** The body for this text and to-dos: the text, a blank line, then the to-do lines. */
export function joinTodos(text: string, todos: Todo[]): string {
  if (todos.length === 0) return text;
  const lines = todos.map((t) => `- [${t.done ? "x" : " "}] ${t.text}`).join("\n");
  return text ? `${text}\n\n${lines}` : lines;
}

/** "1 of 3 to-dos", or "" when there are none. */
export function todoMeta(todos: Todo[]): string {
  if (todos.length === 0) return "";
  return `${todos.filter((t) => t.done).length} of ${todos.length} to-dos`;
}

export type SaveState = "saved" | "saving" | "unsaved" | "error";

/**
 * Saves after a pause in typing, and on `flush` (leaving the note). Edits stay
 * pending until a save succeeds, so a failed one is tried again on leaving.
 */
export function createAutosave<T>({ write, onState, onSaved, delayMs = 700 }: {
  write: () => Promise<T>;
  onState: (s: SaveState) => void;
  onSaved: (v: T) => void;
  delayMs?: number;
}) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending = false;
  const flush = async () => {
    clearTimeout(timer);
    if (!pending) return;
    pending = false;
    onState("saving");
    try {
      const v = await write();
      onState(pending ? "unsaved" : "saved");
      onSaved(v);
    } catch (e) {
      pending = true;
      onState("error");
      console.error("Notes: save", e);
    }
  };
  return {
    schedule() {
      pending = true;
      onState("unsaved");
      clearTimeout(timer);
      timer = setTimeout(flush, delayMs);
    },
    flush,
    /** Drops pending edits, for a note that is being deleted. */
    discard() {
      clearTimeout(timer);
      pending = false;
    },
  };
}

/** What a note is called in a list. */
export function noteTitle(note: { title: string; body: string }): string {
  return note.title || note.body.split("\n")[0] || "Untitled";
}

/** The line under a title on phones: notebook (in All), to-dos or first line, and when. */
export function noteSummary(note: { notebook: string; body: string }, showNotebook: boolean, when: string): string {
  const { todos } = splitTodos(note.body);
  return [showNotebook ? note.notebook : "", todoMeta(todos) || previewOf(note.body), when].filter(Boolean).join(" · ");
}

/** A list preview: the first non-empty line of the text, without to-do lines. */
export function previewOf(body: string): string {
  return splitTodos(body).text.split("\n").find((l) => l.trim()) ?? "";
}
