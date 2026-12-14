import { useState } from "react";
import { api } from "../../lib/api";
import { clock, dayLabel, fmtDuration, today } from "../../lib/format";
import type { StudyEntry } from "../../lib/types";
import { Button, Card, ErrorNote, FIELD, cx } from "../ui";
import { RECENT, RowButtons, ShowMore, SubjectSelect, SubjectTag, useSave, type Props } from "./shared";

type EntryDraft = { id: string; day: string; from: string; to: string; subjectId: string | null; taskId: string | null; note: string };

const blankEntry = (): EntryDraft => ({ id: "", day: today(), from: "", to: "", subjectId: null, taskId: null, note: "" });

function saveEntry(x: EntryDraft) {
  // An end before the start means it went past midnight.
  const [y, m, day] = x.day.split("-").map(Number);
  const n = new Date(y, m - 1, day + (x.to < x.from ? 1 : 0));
  const endDay = `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}-${String(n.getDate()).padStart(2, "0")}`;
  return api.saveEntry({ id: x.id, start: `${x.day} ${x.from}:00`, end: `${endDay} ${x.to}:00`, subjectId: x.subjectId, taskId: x.taskId, note: x.note });
}

export function ManualTime({ d, reload }: Props) {
  const { error, run } = useSave(reload);
  const [edit, setEdit] = useState<EntryDraft>(blankEntry);
  const [all, setAll] = useState(false);
  const draft = (e: StudyEntry): EntryDraft => ({ id: e.id, day: e.start.slice(0, 10), from: e.start.slice(11, 16), to: e.end.slice(11, 16), subjectId: e.subjectId, taskId: e.taskId, note: e.note });
  const tasks = d.tasks.filter((t) => t.id === edit.taskId || (!t.doneAt && (!edit.subjectId || t.subjectId === edit.subjectId)));
  return (
    <Card title={edit.id ? "Edit time added by hand" : "Add time by hand"}>
      <p className="mb-3 text-xs leading-relaxed text-muted">A book, a class, anything away from your devices. Tracked time isn't counted twice.</p>
      <ErrorNote error={error} />
      <form
        className="flex flex-col gap-2"
        aria-label="Time added by hand"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => saveEntry(edit), () => setEdit(blankEntry()));
        }}
      >
        <div className="flex flex-wrap gap-2">
          <SubjectSelect d={d} value={edit.subjectId} onChange={(subjectId) => setEdit({ ...edit, subjectId, taskId: null })} />
          <input type="date" max={today()} value={edit.day} onChange={(e) => setEdit({ ...edit, day: e.target.value })} className={cx(FIELD, "w-[140px] px-2")} aria-label="Day" required />
          <input type="time" value={edit.from} onChange={(e) => setEdit({ ...edit, from: e.target.value })} className={cx(FIELD, "w-[96px] px-2")} aria-label="From" required />
          <input type="time" value={edit.to} onChange={(e) => setEdit({ ...edit, to: e.target.value })} className={cx(FIELD, "w-[96px] px-2")} aria-label="To" required />
        </div>
        <div className="flex flex-wrap gap-2">
          {tasks.length > 0 && (
            <select value={edit.taskId ?? ""} onChange={(e) => setEdit({ ...edit, taskId: e.target.value || null })} className={FIELD} aria-label="Task">
              <option value="">No task</option>
              {tasks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </select>
          )}
          <input value={edit.note} maxLength={500} placeholder="What (e.g. Textbook)" onChange={(e) => setEdit({ ...edit, note: e.target.value })} className={cx(FIELD, "min-w-[100px] flex-1")} aria-label="What" />
          <button type="submit" className="inline-flex h-10 items-center rounded-xl border border-line-strong px-3.5 text-[13px] font-medium hover:bg-sunken">
            {edit.id ? "Save" : "Add"}
          </button>
          {edit.id && <Button onClick={() => setEdit(blankEntry())}>Cancel</Button>}
        </div>
      </form>
      {d.entries.length > 0 && (
        <div className="mt-4 flex flex-col gap-2 border-t border-line pt-3">
          <ul className="flex flex-col">
            {(all ? d.entries : d.entries.slice(0, RECENT)).map((e) => {
              const full = (new Date(e.end.replace(" ", "T")).getTime() - new Date(e.start.replace(" ", "T")).getTime()) / 1000;
              return (
                <li key={e.id} className="flex items-center gap-3 py-1.5 text-[13px]">
                  <div className="min-w-0 flex-1">
                    <div className="truncate">
                      <SubjectTag s={d.subjects.find((s) => s.id === e.subjectId)} />
                    </div>
                    <div className="truncate text-xs text-muted">
                      {dayLabel(e.start.slice(0, 10))} · {clock(e.start)}–{clock(e.end)}
                      {e.note && ` · ${e.note}`}
                    </div>
                  </div>
                  <div className="tabular text-right">
                    {fmtDuration(e.countedSecs)}
                    {e.countedSecs < full && <div className="text-xs text-muted">of {fmtDuration(full)}</div>}
                  </div>
                  <RowButtons name="entry" onEdit={() => setEdit(draft(e))} onDelete={() => run(() => api.deleteStudy("entry", e.id))} />
                </li>
              );
            })}
          </ul>
          <ShowMore open={all} total={d.entries.length} onToggle={() => setAll(!all)} what="added by hand" />
        </div>
      )}
    </Card>
  );
}
