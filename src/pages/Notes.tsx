import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { useLoad } from "../lib/hooks";
import { ErrorNote, cx } from "../components/ui";
import { PageHeader } from "../components/PageHeader";
import { FOCUS_RING, NoteList } from "../components/notes/NoteList";
import { NoteEditor } from "../components/notes/NoteEditor";

/** The note list and editor for one picked notebook (null is All notes). */
function Workspace({ notebook, notebooks, reloadBooks, onError }: {
  notebook: string | null;
  notebooks: string[];
  reloadBooks: () => void;
  onError: (e: string | null) => void;
}) {
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<number | null>(null);
  const { data, reload } = useLoad(() => api.notes(notebook, search), [notebook, search]);
  const notes = data ?? [];
  const current = notes.find((n) => n.id === selected) ?? null;

  useEffect(() => {
    if (selected === null && data?.length) setSelected(data[0].id);
  }, [data, selected]);

  const refresh = () => {
    reload();
    reloadBooks();
  };

  const create = async () => {
    onError(null);
    try {
      const n = await api.createNote(notebook ?? "General", "", "");
      setSelected(n.id);
      refresh();
    } catch (e) {
      onError(String(e));
    }
  };

  return (
    <>
      <NoteList notes={notes} selected={selected} notebook={notebook} search={search} onSearch={setSearch} onSelect={setSelected} onCreate={create} />
      <div className="flex min-w-0 grow basis-full flex-col border-t border-line min-[900px]:basis-0 min-[900px]:border-l min-[900px]:border-t-0">
        {current ? (
          <NoteEditor
            key={current.id}
            note={current}
            notebooks={notebooks}
            onSaved={refresh}
            onDelete={async () => {
              onError(null);
              try {
                await api.deleteNote(current.id);
                setSelected(null);
                refresh();
              } catch (e) {
                onError(String(e));
              }
            }}
          />
        ) : (
          <p className="m-0 px-6 py-16 text-center text-sm text-muted">Select a note or create a new one.</p>
        )}
      </div>
    </>
  );
}

export default function Notes() {
  const { data, reload } = useLoad(() => api.notebooks(), [], 15000);
  const [notebook, setNotebook] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const books = data ?? [];
  const total = books.reduce((s, b) => s + b.count, 0);

  return (
    <>
      <PageHeader title="Notes" phoneOnly className="mb-3" />
      <ErrorNote error={error} />
      <div className="flex min-h-[760px] flex-wrap overflow-hidden rounded-[20px] border border-line">
        <aside aria-label="Notebooks" className="flex w-full shrink-0 flex-col gap-1 bg-sunken px-3.5 py-5 min-[900px]:w-[220px]">
          <p className="mx-2 mb-2 mt-0 text-[11px] uppercase tracking-[0.06em] text-muted">Notebooks</p>
          {[{ name: null as string | null, label: "All notes", count: total }, ...books.map((b) => ({ name: b.name, label: b.name, count: b.count }))].map((b) => {
            const on = notebook === b.name;
            return (
              <button
                key={b.label}
                type="button"
                onClick={() => setNotebook(b.name)}
                aria-current={on ? "true" : undefined}
                className={cx(
                  "flex h-[38px] min-w-0 items-center gap-2 rounded-[10px] px-2.5 text-left text-sm",
                  on ? "bg-focus-soft text-ink" : "text-muted hover:bg-surface hover:text-ink",
                  FOCUS_RING,
                )}
              >
                <span className="min-w-0 flex-1 truncate">{b.label}</span>
                <span className="text-xs text-muted">{b.count}</span>
              </button>
            );
          })}
          <p className="mx-2 mb-0 mt-auto pt-4 text-[11px] leading-normal text-muted">A new notebook starts when you type a new name on a note.</p>
        </aside>
        <Workspace key={notebook ?? "all"} notebook={notebook} notebooks={books.map((b) => b.name)} reloadBooks={reload} onError={setError} />
      </div>
    </>
  );
}
