import { useEffect, useRef, useState } from "react";
import { api } from "../../lib/api";
import { usePhoneLayout } from "../../lib/nav";
import { createAutosave, joinTodos, splitTodos, type SaveState, type Todo } from "../../lib/notes";
import type { Note } from "../../lib/types";

/** What's being typed into one note, saved as you type and on leaving it. */
export function useNoteDraft(note: Note, onSaved: (n: Note) => void) {
  const phone = usePhoneLayout();
  const initial = useRef(splitTodos(note.body));
  const [title, setTitle] = useState(note.title);
  const [text, setText] = useState(initial.current.text);
  const [todos, setTodos] = useState<Todo[]>(initial.current.todos);
  const [notebook, setNotebook] = useState(note.notebook);
  const [newTodo, setNewTodo] = useState("");
  const [state, setState] = useState<SaveState>("saved");

  const latest = useRef({ title, text, todos, notebook, newTodo, onSaved });
  latest.current = { title, text, todos, notebook, newTodo, onSaved };

  const [autosave] = useState(() =>
    createAutosave({
      write: () => {
        const l = latest.current;
        // Phone keyboards often leave a to-do typed but not entered: keep it.
        const typed = phone ? l.newTodo.trim() : "";
        const all = typed ? [...l.todos, { text: typed, done: false }] : l.todos;
        return api.updateNote(note.id, l.notebook, l.title, joinTodos(l.text, all));
      },
      onState: setState,
      onSaved: (n: Note) => latest.current.onSaved(n),
    }),
  );

  // Save pending edits when switching notes, leaving the page or leaving the app.
  useEffect(() => {
    const hidden = () => {
      if (document.visibilityState === "hidden") void autosave.flush();
    };
    document.addEventListener("visibilitychange", hidden);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      void autosave.flush();
    };
  }, [autosave]);

  const edit = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    autosave.schedule();
  };
  const changeTodos = edit(setTodos);

  return {
    title,
    setTitle: edit(setTitle),
    text,
    setText: edit(setText),
    notebook,
    setNotebook: edit(setNotebook),
    todos,
    changeTodos,
    newTodo,
    setNewTodo: phone ? edit(setNewTodo) : setNewTodo,
    addTodo() {
      const t = newTodo.trim();
      if (!t) return;
      setNewTodo("");
      changeTodos([...todos, { text: t, done: false }]);
    },
    state,
    discard: autosave.discard,
  };
}

export type NoteDraft = ReturnType<typeof useNoteDraft>;
