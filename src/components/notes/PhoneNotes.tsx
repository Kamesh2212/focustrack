import { useState } from "react";
import { Plus } from "lucide-react";
import { useBackToClose } from "../../lib/hooks";
import type { Note, Notebook } from "../../lib/types";
import { PageHeader } from "../PageHeader";
import { ErrorNote, cx } from "../ui";
import { FOCUS_RING, NoteList } from "./NoteList";
import { NoteEditor } from "./NoteEditor";
import { useNotes } from "./useNotes";

const scrollToTop = () => document.querySelector("main")?.scrollTo({ top: 0 });

/** Notes on a phone: the list, then the editor as a full screen with Back. */
export function PhoneNotes({ books, notebook, onNotebook, reloadBooks, error, onError }: {
  books: Notebook[];
  notebook: string | null;
  onNotebook: (name: string | null) => void;
  reloadBooks: () => void;
  error: string | null;
  onError: (e: string | null) => void;
}) {
  const notes = useNotes(notebook, reloadBooks, onError);
  const [open, setOpen] = useState<Note | null>(null);
  const screen = useBackToClose(() => setOpen(null));

  const show = (n: Note) => {
    screen.show();
    setOpen(n);
    scrollToTop();
  };

  if (open) {
    return (
      <>
        <ErrorNote error={error} />
        <NoteEditor
          key={open.id}
          note={open}
          notebooks={books.map((b) => b.name)}
          onSaved={(n) => {
            // A save that finishes after Back must not open the note again.
            setOpen((o) => (o?.id === n.id ? n : o));
            notes.refresh();
          }}
          onDelete={async () => {
            if (await notes.remove(open.id)) screen.back();
          }}
          onBack={screen.back}
        />
      </>
    );
  }

  const chips = [{ name: null as string | null, label: "All" }, ...books.map((b) => ({ name: b.name, label: b.name }))];

  return (
    <>
      <PageHeader
        title="Notes"
        className="mb-3"
        actions={
          <button
            type="button"
            aria-label="New note"
            onClick={async () => {
              const n = await notes.create();
              if (n) show(n);
            }}
            className={cx("inline-flex size-11 shrink-0 items-center justify-center rounded-[14px] border border-line-strong text-ink", FOCUS_RING)}
          >
            <Plus size={20} aria-hidden />
          </button>
        }
      />
      <ErrorNote error={error ?? notes.loadError} />
      <NoteList
        notes={notes.data ?? []}
        selected={null}
        notebook={notebook}
        search={notes.search}
        onSearch={notes.setSearch}
        onSelect={(id) => {
          const n = notes.data?.find((x) => x.id === id);
          if (n) show(n);
        }}
      >
        <div role="group" aria-label="Notebook" className="flex flex-wrap gap-1.5">
          {chips.map((c) => {
            const on = notebook === c.name;
            return (
              <button
                key={c.label}
                type="button"
                aria-pressed={on}
                onClick={() => onNotebook(c.name)}
                className={cx(
                  "h-11 min-w-11 max-w-full truncate rounded-full border px-3.5 text-[13px]",
                  on ? "border-focus-soft bg-focus-soft font-semibold text-focus-ink" : "border-line text-muted",
                  FOCUS_RING,
                )}
              >
                {c.label}
              </button>
            );
          })}
        </div>
      </NoteList>
    </>
  );
}
