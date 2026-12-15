import { useState } from "react";
import { api } from "../../lib/api";
import { clock, dayLabel, fmtDuration, today } from "../../lib/format";
import { usePhoneLayout } from "../../lib/nav";
import { entrySpan } from "../../lib/study";
import type { StudyEntry } from "../../lib/types";
import { Button, Card, ConfirmButton, ErrorNote, FIELD, cx } from "../ui";
import { Disclosure, PhoneRow, RECENT, RowButtons, ShowMore, SubjectSelect, SubjectTag, useSave, type Props } from "./shared";

type EntryDraft = { id: string; day: string; from: string; to: string; subjectId: string | null; taskId: string | null; note: string };

const blankEntry = (): EntryDraft => ({ id: "", day: today(), from: "", to: "", subjectId: null, taskId: null, note: "" });

const saveEntry = (x: EntryDraft) =>
  api.saveEntry({ id: x.id, ...entrySpan(x.day, x.from, x.to), subjectId: x.subjectId, taskId: x.taskId, note: x.note });

export function ManualTime({ d, reload }: Props) {
  const { error, run } = useSave(reload);
  const [edit, setEdit] = useState<EntryDraft>(blankEntry);
  const [all, setAll] = useState(false);
  const phone = usePhoneLayout();
  const draft = (e: StudyEntry): EntryDraft => ({ id: e.id, day: e.start.slice(0, 10), from: e.start.slice(11, 16), to: e.end.slice(11, 16), subjectId: e.subjectId, taskId: e.taskId, note: e.note });
  const tasks = d.tasks.filter((t) => t.id === edit.taskId || (!t.doneAt && (!edit.subjectId || t.subjectId === edit.subjectId)));
  const subject = <SubjectSelect d={d} value={edit.subjectId} onChange={(subjectId) => setEdit({ ...edit, subjectId, taskId: null })} />;
  const content = (
    <>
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
        <div className={phone ? "grid grid-cols-2 gap-2" : "flex flex-wrap gap-2"}>
          {phone ? <div className="col-span-2 flex">{subject}</div> : subject}
          <input type="date" max={today()} value={edit.day} onChange={(e) => setEdit({ ...edit, day: e.target.value })} className={cx(FIELD, phone ? "col-span-2 min-h-11 w-full min-w-0 px-2" : "w-[140px] px-2")} aria-label="Day" required />
          <input type="time" value={edit.from} onChange={(e) => setEdit({ ...edit, from: e.target.value })} className={cx(FIELD, phone ? "min-h-11 w-full min-w-0 px-2" : "w-[96px] px-2")} aria-label="From" required />
          <input type="time" value={edit.to} onChange={(e) => setEdit({ ...edit, to: e.target.value })} className={cx(FIELD, phone ? "min-h-11 w-full min-w-0 px-2" : "w-[96px] px-2")} aria-label="To" required />
        </div>
        <div className="flex flex-wrap gap-2">
          {tasks.length > 0 && (
            <select value={edit.taskId ?? ""} onChange={(e) => setEdit({ ...edit, taskId: e.target.value || null })} className={cx(FIELD, phone && "min-h-11 w-full min-w-0")} aria-label="Task">
              <option value="">No task</option>
              {tasks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </select>
          )}
          <input value={edit.note} maxLength={500} placeholder="What (e.g. Textbook)" onChange={(e) => setEdit({ ...edit, note: e.target.value })} className={cx(FIELD, "min-w-[100px] flex-1", phone && "min-h-11")} aria-label="What" />
          <button type="submit" className={cx("inline-flex items-center rounded-xl border border-line-strong px-3.5 text-[13px] font-medium hover:bg-sunken", phone ? "h-11" : "h-10")}>
            {edit.id ? "Save" : "Add"}
          </button>
          {edit.id && (
            <Button size={phone ? "touch" : "md"} onClick={() => setEdit(blankEntry())}>
              Cancel
            </Button>
          )}
          {phone && edit.id && (
            <ConfirmButton size="touch" tone="danger" label="Delete" confirmLabel="Really delete" onConfirm={() => run(() => api.deleteStudy("entry", edit.id), () => setEdit(blankEntry()))} />
          )}
        </div>
      </form>
      {d.entries.length > 0 && (
        <div className="mt-4 flex flex-col gap-2 border-t border-line pt-3">
          <ul className="flex flex-col">
            {(all ? d.entries : d.entries.slice(0, RECENT)).map((e) => {
              const full = (new Date(e.end.replace(" ", "T")).getTime() - new Date(e.start.replace(" ", "T")).getTime()) / 1000;
              const when = `${dayLabel(e.start.slice(0, 10))} · ${clock(e.start)}–${clock(e.end)}${e.note ? ` · ${e.note}` : ""}`;
              if (phone) {
                const counted = e.countedSecs < full ? `${fmtDuration(e.countedSecs)} of ${fmtDuration(full)}` : fmtDuration(e.countedSecs);
                return (
                  <li key={e.id}>
                    <PhoneRow title={<SubjectTag s={d.subjects.find((s) => s.id === e.subjectId)} />} sub={`${when} · ${counted}`} onClick={() => setEdit(draft(e))} />
                  </li>
                );
              }
              return (
                <li key={e.id} className="flex items-center gap-3 py-1.5 text-[13px]">
                  <div className="min-w-0 flex-1">
                    <div className="truncate">
                      <SubjectTag s={d.subjects.find((s) => s.id === e.subjectId)} />
                    </div>
                    <div className="truncate text-xs text-muted">
                      {when}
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
    </>
  );
  if (phone) {
    return (
      <Disclosure title={edit.id ? "Edit time added by hand" : "Add time by hand"} sub="Books, paper, lectures">
        {content}
      </Disclosure>
    );
  }
  return <Card title={edit.id ? "Edit time added by hand" : "Add time by hand"}>{content}</Card>;
}
