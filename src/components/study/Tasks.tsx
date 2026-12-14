import { useState } from "react";
import { Play, Plus } from "lucide-react";
import { api } from "../../lib/api";
import { studyTask } from "../../lib/session";
import { dayLabel, fmtDuration, today } from "../../lib/format";
import type { StudyData, StudyTask } from "../../lib/types";
import { Button, Card, Empty, ErrorNote, FIELD, cx } from "../ui";
import { FORM, RowButtons, SubjectSelect, SubjectTag, useSave, type Props } from "./shared";

type TaskDraft = Pick<StudyTask, "id" | "subjectId" | "title" | "due" | "notes" | "doneAt">;

function TaskForm({ d, edit, setEdit, onSave }: { d: StudyData; edit: TaskDraft; setEdit: (t: TaskDraft | null) => void; onSave: () => void }) {
  return (
    <div className={FORM}>
      <input value={edit.title} maxLength={120} placeholder="What do you want to learn or finish?" onChange={(e) => setEdit({ ...edit, title: e.target.value })} className={FIELD} aria-label="Task" autoFocus />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <SubjectSelect d={d} value={edit.subjectId} onChange={(subjectId) => setEdit({ ...edit, subjectId })} />
        <input type="date" value={edit.due ?? ""} onChange={(e) => setEdit({ ...edit, due: e.target.value || null })} className={FIELD} aria-label="Due date (optional)" />
      </div>
      <textarea
        value={edit.notes}
        maxLength={4000}
        rows={3}
        placeholder="Notes and links (optional)"
        onChange={(e) => setEdit({ ...edit, notes: e.target.value })}
        className={cx(FIELD, "h-auto py-2")}
        aria-label="Notes"
      />
      <div className="flex gap-2">
        <Button variant="primary" onClick={onSave}>
          Save
        </Button>
        <Button onClick={() => setEdit(null)}>Cancel</Button>
      </div>
    </div>
  );
}

export function Tasks({ d, reload }: Props) {
  const { error, run } = useSave(reload);
  const [edit, setEdit] = useState<TaskDraft | null>(null);
  const [showDone, setShowDone] = useState(false);
  const day = today();
  const open = d.tasks.filter((t) => !t.doneAt).sort((a, b) => (a.due ?? "9").localeCompare(b.due ?? "9") || a.title.localeCompare(b.title));
  const done = d.tasks.filter((t) => t.doneAt).sort((a, b) => b.doneAt!.localeCompare(a.doneAt!));
  const draft = (t: StudyTask): TaskDraft => ({ id: t.id, subjectId: t.subjectId, title: t.title, due: t.due, notes: t.notes, doneAt: t.doneAt });
  const subjectOf = (t: StudyTask) => d.subjects.find((s) => s.id === t.subjectId);
  return (
    <Card
      title="Tasks"
      action={
        !edit && (
          <Button onClick={() => setEdit({ id: "", subjectId: null, title: "", due: null, notes: "", doneAt: null })}>
            <Plus size={15} /> Task
          </Button>
        )
      }
    >
      <ErrorNote error={error} />
      {edit && <TaskForm d={d} edit={edit} setEdit={setEdit} onSave={() => run(() => api.saveTask(edit), () => setEdit(null))} />}
      {open.length === 0 && !edit && <Empty>{done.length ? "All done." : "No tasks yet. Add one, and pick it when you start studying."}</Empty>}
      <ul className="flex flex-col gap-1">
        {[...open, ...(showDone ? done : [])].map((t) => {
          const late = !t.doneAt && t.due !== null && t.due < day;
          return (
            <li key={t.id} className="flex flex-wrap items-start gap-3 py-1.5 sm:flex-nowrap">
              <input
                type="checkbox"
                checked={Boolean(t.doneAt)}
                onChange={() => run(() => api.saveTask({ ...draft(t), doneAt: t.doneAt ? null : day }))}
                aria-label={t.doneAt ? `Mark ${t.title} as not done` : `Mark ${t.title} as done`}
                className="mt-0.5 h-[18px] w-[18px] shrink-0 accent-focus"
              />
              <div className="min-w-0 flex-1 basis-40">
                <p className={cx("text-sm", t.doneAt && "text-muted line-through")}>{t.title}</p>
                <p className="mt-0.5 text-xs text-muted">
                  {t.subjectId ? <SubjectTag s={subjectOf(t)} /> : "No subject"}
                  {t.totalSecs > 0 && <span className="tabular"> · {fmtDuration(t.totalSecs)} studied</span>}
                  {t.notes && <span className="whitespace-pre-wrap break-words"> · {t.notes}</span>}
                </p>
              </div>
              {t.due && !t.doneAt && (
                <span className={cx("whitespace-nowrap pt-0.5 text-xs", late ? "font-medium text-distraction-ink" : "text-muted")}>
                  {late ? `Overdue · ${dayLabel(t.due)}` : t.due === day ? "Due today" : `Due ${dayLabel(t.due)}`}
                </span>
              )}
              {!t.doneAt && (
                <Button onClick={() => studyTask(subjectOf(t)?.name ?? "", t.id)}>
                  <Play size={13} /> Study this
                </Button>
              )}
              <RowButtons name={t.title} onEdit={() => setEdit(draft(t))} onDelete={() => run(() => api.deleteStudy("task", t.id))} />
            </li>
          );
        })}
      </ul>
      {done.length > 0 && (
        <button type="button" onClick={() => setShowDone(!showDone)} className="mt-2 text-xs text-muted hover:text-ink">
          {showDone ? "Hide finished" : `Show ${done.length} finished`}
        </button>
      )}
    </Card>
  );
}
