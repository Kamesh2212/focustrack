import { useState } from "react";
import { ChevronLeft, EllipsisVertical, Link2 } from "lucide-react";
import type { SaveState } from "../../lib/notes";
import type { Note } from "../../lib/types";
import { Button, Card, ConfirmButton, cx } from "../ui";
import { FOCUS_RING } from "./NoteList";
import { NoteTodos } from "./NoteTodos";
import type { NoteDraft } from "./useNoteDraft";

const SAVE_TEXT: Record<SaveState, string> = {
  saved: "Saved.",
  saving: "Saving…",
  unsaved: "Editing.",
  error: "Couldn't save. Keep typing to try again.",
};

const HEADER_BUTTON = cx("inline-flex size-11 shrink-0 items-center justify-center rounded-[14px] text-muted", FOCUS_RING);
const FIELD = cx("h-12 w-full min-w-0 truncate rounded-xl border border-line bg-transparent px-3 text-ink placeholder:text-muted", FOCUS_RING);

/** The note editor as a full screen: Back, the fields, then to-dos and text. */
export function PhoneNoteEditor({ note, notebooks, draft, studyName, onStudy, onDelete, onBack }: {
  note: Note;
  notebooks: string[];
  draft: NoteDraft;
  /** The subject this note's notebook can start studying. */
  studyName: string | null;
  onStudy: () => void;
  onDelete: () => void;
  onBack: () => void;
}) {
  const [menu, setMenu] = useState(false);
  return (
    <article className="flex min-w-0 flex-col gap-3">
      <header className="flex items-center gap-3">
        <button type="button" aria-label="Back to notes" onClick={onBack} className={HEADER_BUTTON}>
          <ChevronLeft size={20} aria-hidden />
        </button>
        <h1 className="min-w-0 flex-1 truncate font-display text-xl font-semibold">{draft.notebook || "General"}</h1>
        <button
          type="button"
          aria-label="Note actions"
          aria-expanded={menu}
          onClick={() => setMenu(!menu)}
          className={cx(HEADER_BUTTON, "border border-line")}
        >
          <EllipsisVertical size={20} aria-hidden />
        </button>
      </header>
      {menu && (
        <Card compact>
          <div className="flex flex-wrap gap-2">
            {studyName && (
              <Button size="touch" onClick={onStudy}>
                <span className="max-w-56 truncate">Study {studyName} now</span>
              </Button>
            )}
            <ConfirmButton size="touch" tone="danger" label="Delete note" confirmLabel="Delete for good" onConfirm={onDelete} />
          </div>
        </Card>
      )}
      <label className="flex flex-col gap-1.5 text-xs text-muted">
        Title
        <input value={draft.title} onChange={(e) => draft.setTitle(e.target.value)} maxLength={200} aria-label="Note title" className={cx(FIELD, "text-sm")} />
      </label>
      <label className="flex flex-col gap-1.5 text-xs text-muted">
        Notebook
        <input
          list="ft-notebooks"
          value={draft.notebook}
          maxLength={60}
          aria-label="Notebook"
          onChange={(e) => draft.setNotebook(e.target.value)}
          className={cx(FIELD, "text-sm")}
        />
        <span>A new notebook starts when you type a new name.</span>
      </label>
      <datalist id="ft-notebooks">
        {notebooks.map((n) => (
          <option key={n} value={n} />
        ))}
      </datalist>
      {note.sessionLabel && (
        <p className="m-0 flex items-center gap-1 text-xs text-muted">
          <Link2 size={12} aria-hidden className="shrink-0" />
          <span className="min-w-0 truncate">Written during “{note.sessionLabel}”</span>
        </p>
      )}
      <Card compact className="flex flex-col">
        <NoteTodos draft={draft} />
        <textarea
          value={draft.text}
          rows={12}
          onChange={(e) => draft.setText(e.target.value)}
          placeholder="Start writing…"
          aria-label="Note text"
          className={cx("mt-2 w-full resize-none border-0 border-t border-line bg-transparent px-0 pt-3 text-sm leading-relaxed text-ink placeholder:text-muted", FOCUS_RING)}
        />
      </Card>
      <p className="m-0 text-xs text-muted">
        <span role="status" className={cx(draft.state === "error" && "text-distraction-ink")}>{SAVE_TEXT[draft.state]}</span> Lines starting with - [ ] become to-dos.
      </p>
    </article>
  );
}
