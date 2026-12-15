import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PageContext } from "../src/lib/nav";
import { createAutosave, noteSummary, noteTitle, type SaveState } from "../src/lib/notes";
import Notes from "../src/pages/Notes";
import { NoteEditor } from "../src/components/notes/NoteEditor";

const data = vi.hoisted(() => ({
  books: [{ name: "Algorithms", count: 2, updatedAt: "" }],
  notes: [
    { id: 1, notebook: "Algorithms", title: "Exam checklist", body: "- [x] Trees\n- [ ] Graphs", focusSessionId: null, sessionLabel: "Study session", createdAt: "2026-12-01 09:00:00", updatedAt: "2026-12-01 09:00:00" },
    { id: 2, notebook: "Algorithms", title: "", body: "Two pointers\nmore", focusSessionId: null, sessionLabel: null, createdAt: "2026-12-01 09:00:00", updatedAt: "2026-12-01 09:00:00" },
  ],
}));

vi.mock("../src/lib/api", () => ({ api: { notebooks: () => data.books, notes: () => data.notes } }));
vi.mock("../src/lib/hooks", async (original) => ({
  ...(await original<object>()),
  useLoad: (fn: () => unknown) => ({ data: fn(), error: null, reload: () => {} }),
}));
vi.stubGlobal("window", { location: { hash: "" } });

const render = (node: ReactNode, phone = true) =>
  renderToStaticMarkup(<PageContext.Provider value={{ page: "notes", phone }}>{node}</PageContext.Provider>);

describe("Notes on a phone", () => {
  const html = render(<Notes />);

  it("shows only the list, in the designed order", () => {
    const at = [">Notes</h1>", 'aria-label="New note"', 'aria-label="Today pages"', 'aria-label="Search notes"', 'aria-label="Notebook"', "Exam checklist"].map((p) => html.indexOf(p));
    expect(at).not.toContain(-1);
    expect(at).toEqual([...at].sort((a, b) => a - b));
    expect(html).not.toContain('aria-label="Note text"');
  });

  it("opens the editor as a screen with Back, to-dos and actions", () => {
    const editor = render(<NoteEditor note={data.notes[0]} notebooks={["Algorithms"]} onSaved={() => {}} onDelete={() => {}} />);
    for (const part of ['aria-label="Back to notes"', 'aria-label="Note actions"', 'aria-label="Note title"', 'aria-label="Notebook"', 'aria-label="New to-do"', 'aria-label="Note text"', "Graphs", "Written during", "become to-dos"]) {
      expect(editor).toContain(part);
    }
  });

  it("keeps the side-by-side layout on desktop", () => {
    const desktop = render(<Notes />, false);
    expect(desktop).toContain('aria-label="Notebooks"');
    expect(desktop).toContain("Select a note or create a new one.");
    expect(desktop).not.toContain("Back to notes");
  });
});

describe("note list lines", () => {
  it("names an untitled note by its first line", () => {
    expect(noteTitle(data.notes[1])).toBe("Two pointers");
    expect(noteTitle({ title: "", body: "" })).toBe("Untitled");
  });

  it("sums a note up by its to-dos, else its first line", () => {
    expect(noteSummary(data.notes[0], false, "Today")).toBe("1 of 2 to-dos · Today");
    expect(noteSummary(data.notes[1], true, "Fri")).toBe("Algorithms · Two pointers · Fri");
  });
});

describe("autosave", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  const setup = (write = vi.fn<() => Promise<string>>(async () => "ok")) => {
    const states: SaveState[] = [];
    const onSaved = vi.fn<(v: string) => void>();
    return { write, states, onSaved, saver: createAutosave({ write, onState: (s) => states.push(s), onSaved }) };
  };

  it("saves once after a pause", async () => {
    const { write, states, saver } = setup();
    saver.schedule();
    saver.schedule();
    await vi.advanceTimersByTimeAsync(700);
    expect(write).toHaveBeenCalledTimes(1);
    expect(states.at(-1)).toBe("saved");
  });

  it("saves at once on leaving, and only when there is something to save", async () => {
    const { write, onSaved, saver } = setup();
    await saver.flush();
    expect(write).not.toHaveBeenCalled();
    saver.schedule();
    await saver.flush();
    await vi.advanceTimersByTimeAsync(700);
    expect(write).toHaveBeenCalledTimes(1);
    expect(onSaved).toHaveBeenCalledWith("ok");
  });

  it("tries a failed save again on leaving", async () => {
    const write = vi.fn<() => Promise<string>>(async () => "ok").mockRejectedValueOnce(new Error("disk"));
    const { states, saver } = setup(write);
    vi.spyOn(console, "error").mockImplementation(() => {});
    saver.schedule();
    await vi.advanceTimersByTimeAsync(700);
    expect(states.at(-1)).toBe("error");
    await saver.flush();
    expect(write).toHaveBeenCalledTimes(2);
    expect(states.at(-1)).toBe("saved");
  });

  it("drops the edits of a deleted note", async () => {
    const { write, saver } = setup();
    saver.schedule();
    saver.discard();
    await saver.flush();
    expect(write).not.toHaveBeenCalled();
  });
});
