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

/** A list preview: the first non-empty line of the text, without to-do lines. */
export function previewOf(body: string): string {
  return splitTodos(body).text.split("\n").find((l) => l.trim()) ?? "";
}
