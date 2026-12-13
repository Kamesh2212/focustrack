import { useEffect, useRef, useState } from "react";
import { api } from "../lib/api";
import { logged } from "../lib/logged";
import { isPhone, usePlatform } from "../lib/platform";
import { Button, cx } from "./ui";

export type SaveState = "saved" | "saving" | "unsaved" | "error";

/** The note a running session writes to, kept so leaving Today and coming back finds it. */
function sessionNoteId(key: string): number | null {
  try {
    const v = Number(localStorage.getItem(key));
    return v > 0 ? v : null;
  } catch {
    return null;
  }
}

const SAVE_TEXT: Record<SaveState, string> = { saved: "Saves as you type", unsaved: "Saves as you type", saving: "Saving…", error: "Couldn't save. Keep typing to try again." };

/**
 * One note for the running session (#114): created by the first words typed,
 * then updated. Saves run one after another, so fast typing can't make two notes.
 */
export function SessionNote({ notebook, title, sessionKey }: { notebook: string; title: string; sessionKey: string }) {
  const key = `ft-session-note:${sessionKey}`;
  const [text, setText] = useState("");
  const [state, setState] = useState<SaveState>("saved");
  const id = useRef<number | null>(sessionNoteId(key));
  const latest = useRef(text);
  latest.current = text;
  const queue = useRef<Promise<void>>(Promise.resolve());
  const timer = useRef<number | null>(null);

  const write = () => {
    timer.current = null;
    queue.current = queue.current
      .then(async () => {
        const body = latest.current;
        if (id.current !== null) {
          await api.updateNote(id.current, notebook, title, body);
        } else if (body.trim()) {
          id.current = (await api.createNote(notebook, title, body)).id;
          try {
            localStorage.setItem(key, String(id.current));
          } catch {
            // Without storage, coming back to Today starts a new note.
          }
        }
      })
      .then(
        () => setState("saved"),
        () => setState("error"),
      );
  };

  // The session's note so far, when coming back to it.
  useEffect(() => {
    const known = id.current;
    if (known === null) return;
    let live = true;
    api.notes(notebook).then((notes) => {
      const n = notes.find((x) => x.id === known);
      if (live && n) setText(n.body);
    }, logged("Notes: session note"));
    return () => {
      live = false;
    };
  }, [notebook]);

  // Save what's pending when leaving.
  useEffect(
    () => () => {
      if (timer.current) {
        window.clearTimeout(timer.current);
        write();
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  return (
    <label className="flex flex-col gap-2 text-xs text-muted">
      <span role="status">{SAVE_TEXT[state]}</span>
      <textarea
        value={text}
        rows={4}
        maxLength={20000}
        placeholder="What you're thinking as you work…"
        onChange={(e) => {
          setText(e.target.value);
          setState("unsaved");
          if (timer.current) window.clearTimeout(timer.current);
          timer.current = window.setTimeout(write, 700);
        }}
        className="resize-none rounded-xl border border-line-strong bg-sunken px-3 py-2.5 text-sm text-ink placeholder:text-muted"
      />
    </label>
  );
}

export function QuickNote() {
  const phone = isPhone(usePlatform());
  const [text, setText] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const save = async () => {
    const t = text.trim();
    if (!t) return;
    try {
      await api.createNote("Quick notes", t.split("\n")[0].slice(0, 60), t);
      setText("");
      setStatus("Saved to Quick notes ✓");
    } catch (e) {
      setStatus(String(e));
    }
    window.setTimeout(() => setStatus(null), 3000);
  };
  return (
    <div>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) save();
        }}
        rows={3}
        placeholder={phone ? "Jot something down…" : "Jot something down… (Ctrl+Enter to save)"}
        className="w-full resize-none rounded-xl border border-line-strong bg-sunken px-3 py-2.5 text-sm outline-none focus:border-focus"
        aria-label="Quick note (goes to Quick notes)"
      />
      <div className={cx("mt-2 flex items-center gap-3", phone && "[&>button]:min-h-11")}>
        <Button onClick={save} disabled={!text.trim()}>
          Save note
        </Button>
        {status && <span role="status" className="text-xs text-muted">{status}</span>}
      </div>
    </div>
  );
}
