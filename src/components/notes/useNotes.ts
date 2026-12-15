import { useState } from "react";
import { api } from "../../lib/api";
import { useLoad } from "../../lib/hooks";

/** The picked notebook's notes (null is All notes), with search, create and delete. */
export function useNotes(notebook: string | null, reloadBooks: () => void, onError: (e: string | null) => void) {
  const [search, setSearch] = useState("");
  const { data, error, reload } = useLoad(() => api.notes(notebook, search), [notebook, search]);

  const refresh = () => {
    reload();
    reloadBooks();
  };

  /** Runs a change and reloads; null when it failed. */
  const attempt = async <T,>(change: () => Promise<T>) => {
    onError(null);
    try {
      const result = await change();
      refresh();
      return result;
    } catch (e) {
      onError(String(e));
      return null;
    }
  };

  return {
    search,
    setSearch,
    data,
    loadError: error,
    refresh,
    create: () => attempt(() => api.createNote(notebook ?? "General", "", "")),
    remove: (id: number) => attempt(() => api.deleteNote(id).then(() => true)),
  };
}
