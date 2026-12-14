import { useState } from "react";
import { Play, Plus } from "lucide-react";
import { api } from "../../lib/api";
import { studyTask } from "../../lib/session";
import { usePhoneLayout } from "../../lib/nav";
import { splitTasks } from "../../lib/study";
import { dayLabel, fmtDuration, today } from "../../lib/format";
import type { StudyData, StudyTask } from "../../lib/types";
import { Button, Card, Empty, ErrorNote, FIELD, cx } from "../ui";
import { AddButton, FORM, FormActions, PhoneRow, RowButtons, SubjectSelect, SubjectTag, useSave, type Props } from "./shared";

type TaskDraft = Pick<StudyTask, "id" | "subjectId" | "title" | "due" | "notes" | "doneAt">;

function TaskForm({ d, edit, setEdit, onSave, onDelete }: { d: StudyData; edit: TaskDraft; setEdit: (t: TaskDraft | null) => void; onSave: () => void; onDelete?: () => void }) {
  const phone = usePhoneLayout();
  const field = cx(FIELD, phone && "min-h-11");
  return (
    <div className={FORM}>
      <input value={edit.title} maxLength={120} placeholder="What do you want to learn or finish?" onChange={(e) => setEdit({ ...edit, title: e.target.value })} className={field} aria-label="Task" autoFocus />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <SubjectSelect d={d} value={edit.subjectId} onChange={(subjectId) => setEdit({ ...edit, subjectId })} />
        <input type="date" value={edit.due ?? ""} onChange={(e) => setEdit({ ...edit, due: e.target.value || null })} className={field} aria-label="Due date (optional)" />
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
      <FormActions onSave={onSave} onCancel={() => setEdit(null)} onDelete={edit.id ? onDelete : undefined} />
    </div>
  );
}

export function Tasks({ d, reload }: Props) {
  const { error, run } = useSave(reload);
  const [edit, setEdit] = useState<TaskDraft | null>(null);
  const [showDone, setShowDone] = useState(false);
  const day = today();
  const phone = usePhoneLayout();
  const { open, done } = splitTasks(d.tasks);
  const draft = (t: StudyTask): TaskDraft => ({ id: t.id, subjectId: t.subjectId, title: t.title, due: t.due, notes: t.notes, doneAt: t.doneAt });
  const subjectOf = (t: StudyTask) => d.subjects.find((s) => s.id === t.subjectId);
  const shown = [...open, ...(showDone ? done : [])];
  const isLate = (t: StudyTask) => !t.doneAt && t.due !== null && t.due < day;
  const dueText = (t: StudyTask) => (isLate(t) ? `Overdue · ${dayLabel(t.due!)}` : t.due === day ? "Due today" : `Due ${dayLabel(t.due!)}`);
  const doneLabel = (t: StudyTask) => (t.doneAt ? `Mark ${t.title} as not done` : `Mark ${t.title} as done`);
  const toggle = (t: StudyTask) => run(() => api.saveTask({ ...draft(t), doneAt: t.doneAt ? null : day }));
  const study = (t: { id: string; subjectId: string | null }) => studyTask(d.subjects.find((s) => s.id === t.subjectId)?.name ?? "", t.id);
  const details = (t: StudyTask) => (
    <>
      {t.subjectId ? <SubjectTag s={subjectOf(t)} /> : "No subject"}
      {t.totalSecs > 0 && <span className="tabular"> · {fmtDuration(t.totalSecs)} studied</span>}
      {t.notes && <span className="whitespace-pre-wrap break-words"> · {t.notes}</span>}
    </>
  );
  const form = edit && (
    <TaskForm
      d={d}
      edit={edit}
      setEdit={setEdit}
      onSave={() => run(() => api.saveTask(edit), () => setEdit(null))}
      onDelete={() => run(() => api.deleteStudy("task", edit.id), () => setEdit(null))}
    />
  );
  const empty = open.length === 0 && !edit && <Empty>{done.length ? "All done." : "No tasks yet. Add one, and pick it when you start studying."}</Empty>;
  const add = () => setEdit({ id: "", subjectId: null, title: "", due: null, notes: "", doneAt: null });

  // Phones: a row opens its form in place, which also starts studying it.
  if (phone) {
    return (
      <Card title="Tasks" compact>
        <ErrorNote error={error} />
        {empty}
        <ul className="flex flex-col gap-2">
          {shown.map((t) => (
            <li key={t.id}>
              {edit?.id === t.id ? (
                <>
                  {!t.doneAt && (
                    <div className="mb-2 flex flex-col">
                      <Button variant="primary" size="touch" onClick={() => study(t)}>
                        <Play size={13} /> Study this
                      </Button>
                    </div>
                  )}
                  {form}
                </>
              ) : (
                <div className="flex items-center gap-2">
                  <div className="min-w-0 flex-1">
                    <PhoneRow
                      title={<span className={cx(t.doneAt && "text-muted line-through")}>{t.title}</span>}
                      sub={
                        <>
                          {t.due && !t.doneAt && <span className={cx(isLate(t) && "font-medium text-distraction-ink")}>{dueText(t)} · </span>}
                          {details(t)}
                        </>
                      }
                      onClick={() => setEdit(draft(t))}
                    />
                  </div>
                  <label className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] border border-line-strong">
                    <input type="checkbox" checked={Boolean(t.doneAt)} onChange={() => toggle(t)} aria-label={doneLabel(t)} className="h-5 w-5 accent-focus" />
                  </label>
                </div>
              )}
            </li>
          ))}
        </ul>
        {done.length > 0 && (
          <button type="button" onClick={() => setShowDone(!showDone)} className="min-h-11 text-xs text-muted">
            {showDone ? "Hide finished" : `Show ${done.length} finished`}
          </button>
        )}
        {edit && !edit.id && <div className="mt-3">{form}</div>}
        {!edit && <AddButton onClick={add}>Add task</AddButton>}
      </Card>
    );
  }

  return (
    <Card
      title="Tasks"
      action={
        !edit && (
          <Button onClick={add}>
            <Plus size={15} /> Task
          </Button>
        )
      }
    >
      <ErrorNote error={error} />
      {form}
      {empty}
      <ul className="flex flex-col gap-1">
        {shown.map((t) => {
          const late = isLate(t);
          return (
            <li key={t.id} className="flex flex-wrap items-start gap-3 py-1.5 sm:flex-nowrap">
              <input
                type="checkbox"
                checked={Boolean(t.doneAt)}
                onChange={() => toggle(t)}
                aria-label={doneLabel(t)}
                className="mt-0.5 h-[18px] w-[18px] shrink-0 accent-focus"
              />
              <div className="min-w-0 flex-1 basis-40">
                <p className={cx("text-sm", t.doneAt && "text-muted line-through")}>{t.title}</p>
                <p className="mt-0.5 text-xs text-muted">{details(t)}</p>
              </div>
              {t.due && !t.doneAt && (
                <span className={cx("whitespace-nowrap pt-0.5 text-xs", late ? "font-medium text-distraction-ink" : "text-muted")}>
                  {dueText(t)}
                </span>
              )}
              {!t.doneAt && (
                <Button onClick={() => study(t)}>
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
