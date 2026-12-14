import { useState } from "react";
import { Link2 } from "lucide-react";
import { dayLabel, clock } from "../../lib/format";
import type { SaveState } from "../../lib/notes";
import { usePhoneLayout } from "../../lib/nav";
import { studySubject } from "../../lib/session";
import type { Note } from "../../lib/types";
import { Button, cx } from "../ui";
import { FOCUS_RING } from "./NoteList";
import { NoteTodos } from "./NoteTodos";
import { PhoneNoteEditor } from "./PhoneNoteEditor";
import { useNoteDraft } from "./useNoteDraft";

const SAVE_LABEL: Record<SaveState, string> = { saved: "Saved", saving: "Saving…", unsaved: "Editing", error: "Couldn't save" };
const NO_STUDY = ["Quick notes", "General"];

/** Autosaving editor for one note: title, text and to-dos. Keyed by note id, so switching notes saves the old one. */
export function NoteEditor({ note, notebooks, onSaved, onDelete, onBack }: {
  note: Note;
  notebooks: string[];
  onSaved: (n: Note) => void;
  onDelete: () => void;
  /** Back to the list, on phones. */
  onBack?: () => void;
}) {
  const draft = useNoteDraft(note, onSaved);
  const phone = usePhoneLayout();
  const [confirming, setConfirming] = useState(false);
  const { title, setTitle, text, setText, notebook, setNotebook, state } = draft;
  // Drop unsaved edits of a note that is being deleted.
  const remove = () => {
    draft.discard();
    onDelete();
  };
  const studyName = NO_STUDY.includes(note.notebook) ? null : note.notebook;

  if (phone) {
    return (
      <PhoneNoteEditor
        note={note}
        notebooks={notebooks}
        draft={draft}
        studyName={studyName}
        onStudy={() => studySubject(note.notebook)}
        onDelete={remove}
        onBack={() => onBack?.()}
      />
    );
  }

  return (
    <article className="flex min-h-[420px] min-w-0 flex-col gap-4 bg-surface px-6 py-8 min-[900px]:px-12">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-muted">
        <span className="flex min-w-0 items-center gap-1">
          <input
            list="ft-notebooks"
            value={notebook}
            maxLength={60}
            aria-label="Notebook"
            onChange={(e) => setNotebook(e.target.value)}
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
        onChange={(e) => setTitle(e.target.value)}
        placeholder="Title"
        maxLength={200}
        aria-label="Note title"
        className={cx("w-full min-w-0 truncate border-0 bg-transparent p-0 font-display text-[32px] font-semibold text-ink placeholder:text-muted", FOCUS_RING)}
      />
      <textarea
        value={text}
        rows={10}
        onChange={(e) => setText(e.target.value)}
        placeholder="Start writing…"
        aria-label="Note text"
        className={cx("min-h-[200px] w-full flex-1 resize-none border-0 bg-transparent p-0 text-[15px] leading-[1.7] text-ink placeholder:text-muted", FOCUS_RING)}
      />
      <div className="flex flex-col gap-2.5 border-t border-line pt-4">
        <p className="m-0 text-xs text-muted">To-dos</p>
        <NoteTodos draft={draft} />
      </div>
      <div className="mt-auto flex flex-wrap items-center gap-2">
        {studyName && <Button onClick={() => studySubject(studyName)}>Study {studyName} now</Button>}
        {confirming ? (
          <span className="flex items-center gap-2 text-sm">
            Delete this note?
            <Button variant="danger" onClick={remove}>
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
