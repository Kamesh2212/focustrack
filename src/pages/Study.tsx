import { useState } from "react";
import { Link2, Pencil, Play, Plus, Trash2 } from "lucide-react";
import { api } from "../lib/api";
import { useLoad } from "../lib/hooks";
import { openPage } from "../lib/nav";
import { newSession, studyTask } from "../lib/session";
import { clock, dayLabel, fmtDuration, today, weekdayShort } from "../lib/format";
import type { FocusRecord, StudyData, StudyEntry, StudySubject, StudyTask } from "../lib/types";
import { Button, Card, Empty, ErrorNote, FIELD, cx } from "../components/ui";
import { PageHeader } from "../components/PageHeader";
import { RunningBanner } from "../components/session/ActiveSession";
import { Challenges } from "../components/Challenges";
import { isPhone, usePlatform } from "../lib/platform";

const COLORS = ["#8B8CFF", "#5ED3A3", "#F2B66D", "#14b8a6", "#0ea5e9", "#ef4444", "#ec4899", "#8b5cf6"];
const ICONS = ["📘", "💻", "📐", "🧪", "🌍", "📖", "🎓", "🧠", "🎵", "🏛️"];
/** Rows shown before "Show all". */
const RECENT = 3;
/** An add or edit form inside a card. */
const FORM = "mb-4 flex flex-col gap-3 rounded-2xl border border-line-strong p-3 text-sm";

type Props = { d: StudyData; reload: () => void };

function SubjectTag({ s }: { s: StudySubject | undefined }) {
  if (!s) return <span>No subject</span>;
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: s.color }} aria-hidden />
      {s.name}
    </span>
  );
}

function SubjectSelect({ d, value, onChange }: { d: StudyData; value: string | null; onChange: (id: string | null) => void }) {
  return (
    <select value={value ?? ""} onChange={(e) => onChange(e.target.value || null)} className={cx(FIELD, "min-w-[120px] flex-1")} aria-label="Subject">
      <option value="">No subject</option>
      {d.subjects
        .filter((s) => !s.archived || s.id === value)
        .map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
    </select>
  );
}

function RowButtons({ name, onEdit, onDelete }: { name: string; onEdit: () => void; onDelete: () => void }) {
  const [sure, setSure] = useState(false);
  if (sure) {
    return (
      <span className="flex shrink-0 gap-1.5">
        <Button variant="danger" onClick={onDelete}>
          Delete
        </Button>
        <Button onClick={() => setSure(false)}>Keep</Button>
      </span>
    );
  }
  const icon = "rounded-lg p-1.5 text-muted hover:bg-sunken hover:text-ink";
  return (
    <span className="flex shrink-0">
      <button type="button" onClick={onEdit} className={icon} aria-label={`Edit ${name}`}>
        <Pencil size={14} />
      </button>
      <button type="button" onClick={() => setSure(true)} className={cx(icon, "hover:text-distraction-ink")} aria-label={`Delete ${name}`}>
        <Trash2 size={14} />
      </button>
    </span>
  );
}

function ShowMore({ open, total, onToggle, what }: { open: boolean; total: number; onToggle: () => void; what: string }) {
  if (total <= RECENT) return null;
  return (
    <button type="button" onClick={onToggle} className="self-start text-xs text-focus-ink hover:underline">
      {open ? "Show fewer" : `Show all ${total} ${what}`}
    </button>
  );
}

/** Saves, shows what went wrong, and reloads. */
function useSave(reload: () => void) {
  const [error, setError] = useState<string | null>(null);
  const run = async (action: () => Promise<unknown>, done?: () => void) => {
    setError(null);
    try {
      await action();
      done?.();
      reload();
    } catch (e) {
      setError(String(e).replace(/^Error: /, ""));
    }
  };
  return { error, run };
}

// ------------------------------------------------------------- subjects

type SubjectDraft = Pick<StudySubject, "id" | "name" | "color" | "icon" | "weeklyGoalMins" | "archived">;

function SubjectForm({ edit, setEdit, onSave }: { edit: SubjectDraft; setEdit: (s: SubjectDraft | null) => void; onSave: () => void }) {
  return (
    <div className={FORM}>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5 text-xs text-muted">
          Name
          <input value={edit.name} maxLength={60} placeholder="e.g. Maths" onChange={(e) => setEdit({ ...edit, name: e.target.value })} className={FIELD} autoFocus />
        </label>
        <label className="flex flex-col gap-1.5 text-xs text-muted">
          Weekly target in hours (optional)
          <input
            type="number"
            min={0}
            max={168}
            step={0.5}
            value={edit.weeklyGoalMins === null ? "" : edit.weeklyGoalMins / 60}
            onChange={(e) => setEdit({ ...edit, weeklyGoalMins: Number(e.target.value) > 0 ? Math.round(Number(e.target.value) * 60) : null })}
            className={FIELD}
          />
        </label>
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Colour">
        {COLORS.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setEdit({ ...edit, color: c })}
            aria-label={`Colour ${c}`}
            aria-pressed={edit.color === c}
            className={cx("h-7 w-7 rounded-full", edit.color === c && "ring-2 ring-ink ring-offset-2 ring-offset-surface")}
            style={{ background: c }}
          />
        ))}
      </div>
      <div className="flex flex-wrap gap-1" role="group" aria-label="Icon">
        {ICONS.map((i) => (
          <button key={i} type="button" onClick={() => setEdit({ ...edit, icon: i })} aria-pressed={edit.icon === i} className={cx("h-8 w-8 rounded-lg", edit.icon === i && "bg-focus-soft")}>
            {i}
          </button>
        ))}
      </div>
      {edit.id && (
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={edit.archived} onChange={(e) => setEdit({ ...edit, archived: e.target.checked })} className="accent-focus" />
          Archived (keeps its time, hidden when starting a session)
        </label>
      )}
      <div className="flex gap-2">
        <Button variant="primary" onClick={onSave}>
          Save
        </Button>
        <Button onClick={() => setEdit(null)}>Cancel</Button>
      </div>
    </div>
  );
}

function Subjects({ d, reload }: Props) {
  const { error, run } = useSave(reload);
  const [edit, setEdit] = useState<SubjectDraft | null>(null);
  const blank: SubjectDraft = { id: "", name: "", color: COLORS[d.subjects.length % COLORS.length], icon: ICONS[0], weeklyGoalMins: null, archived: false };
  return (
    <Card
      title="Subjects"
      action={
        !edit && (
          <Button onClick={() => setEdit(blank)}>
            <Plus size={15} /> Subject
          </Button>
        )
      }
    >
      <ErrorNote error={error} />
      {edit && <SubjectForm edit={edit} setEdit={setEdit} onSave={() => run(() => api.saveSubject(edit), () => setEdit(null))} />}
      {d.subjects.length === 0 && !edit ? (
        <Empty>Add what you're learning: maths, a language, programming…</Empty>
      ) : (
        <ul className="flex flex-col gap-2">
          {d.subjects.map((s) => {
            const goal = s.weeklyGoalMins ? s.weeklyGoalMins * 60 : 0;
            return (
              <li key={s.id} className={cx("flex items-center gap-3.5 rounded-2xl bg-sunken p-3", s.archived && "opacity-50")}>
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-lg" style={{ background: s.color }} aria-hidden>
                  {s.icon}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-col justify-between gap-x-3 sm:flex-row sm:items-baseline">
                    <span className="truncate font-medium">{s.name}</span>
                    <span className="tabular text-xs text-muted sm:shrink-0">
                      {fmtDuration(s.weekSecs)}
                      {goal > 0 && ` of ${fmtDuration(goal)}`} this week
                    </span>
                  </div>
                  <div
                    className="mt-2 h-1.5 overflow-hidden rounded-full bg-line"
                    role={goal > 0 ? "meter" : undefined}
                    aria-label={goal > 0 ? `${s.name} this week` : undefined}
                    aria-valuemin={goal > 0 ? 0 : undefined}
                    aria-valuemax={goal > 0 ? goal : undefined}
                    aria-valuenow={goal > 0 ? Math.min(goal, s.weekSecs) : undefined}
                  >
                    {goal > 0 && <div className="h-full rounded-full" style={{ background: s.color, width: `${Math.min(100, (s.weekSecs / goal) * 100)}%` }} />}
                  </div>
                </div>
                <span className="tabular hidden w-20 shrink-0 text-right text-xs text-muted sm:block">{fmtDuration(s.totalSecs)} in all</span>
                <RowButtons
                  name={s.name}
                  onEdit={() => setEdit({ id: s.id, name: s.name, color: s.color, icon: s.icon, weeklyGoalMins: s.weeklyGoalMins, archived: s.archived })}
                  onDelete={() => run(() => api.deleteStudy("subject", s.id))}
                />
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------- tasks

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

function Tasks({ d, reload }: Props) {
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

// ----------------------------------------------------------------- time

/** The last two weeks: tracked time, and time added by hand on top. */
function TwoWeeks({ d }: { d: StudyData }) {
  const max = Math.max(1800, ...d.days.map((x) => x.trackedSecs + x.manualSecs));
  const key = (cls: string, label: string) => (
    <span className="flex items-center gap-1.5">
      <span className={cx("h-2 w-2 rounded-sm", cls)} aria-hidden />
      {label}
    </span>
  );
  return (
    <Card
      title="Last 14 days"
      action={
        <span className="flex gap-2.5 text-[11px] text-muted">
          {key("bg-focus", "Tracked")}
          {key("bg-focus/45", "By hand")}
        </span>
      }
    >
      <ul className="flex h-32 items-end gap-1.5" aria-label="Study time per day, last 14 days">
        {d.days.map((x) => (
          <li
            key={x.day}
            className="flex h-full min-w-0 flex-1 flex-col justify-end gap-0.5"
            title={`${dayLabel(x.day)}: ${fmtDuration(x.trackedSecs)} tracked, ${fmtDuration(x.manualSecs)} by hand`}
          >
            <span className="sr-only">
              {dayLabel(x.day)}: {fmtDuration(x.trackedSecs)} tracked, {fmtDuration(x.manualSecs)} by hand
            </span>
            {x.manualSecs > 0 && <div className="rounded bg-focus/45" style={{ height: `${(x.manualSecs / max) * 82}%` }} />}
            {x.trackedSecs > 0 && <div className="rounded bg-focus" style={{ height: `${(x.trackedSecs / max) * 82}%` }} />}
            <div className="mt-1 truncate text-center text-[10px] text-muted" aria-hidden>
              {weekdayShort(x.day).slice(0, 2)}
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-muted">
        Tracked {fmtDuration(d.weekTrackedSecs)} · by hand {fmtDuration(d.weekManualSecs)} this week
      </p>
    </Card>
  );
}

type EntryDraft = { id: string; day: string; from: string; to: string; subjectId: string | null; taskId: string | null; note: string };

const blankEntry = (): EntryDraft => ({ id: "", day: today(), from: "", to: "", subjectId: null, taskId: null, note: "" });

function saveEntry(x: EntryDraft) {
  // An end before the start means it went past midnight.
  const [y, m, day] = x.day.split("-").map(Number);
  const n = new Date(y, m - 1, day + (x.to < x.from ? 1 : 0));
  const endDay = `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}-${String(n.getDate()).padStart(2, "0")}`;
  return api.saveEntry({ id: x.id, start: `${x.day} ${x.from}:00`, end: `${endDay} ${x.to}:00`, subjectId: x.subjectId, taskId: x.taskId, note: x.note });
}

function ManualTime({ d, reload }: Props) {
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

// ---------------------------------------------------------------- links

function Resources() {
  const { data, reload } = useLoad(() => api.resources(), []);
  const { error, run } = useSave(reload);
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [subject, setSubject] = useState("");
  const add = () =>
    run(
      () => api.addResource(title, url, subject || null),
      () => {
        setTitle("");
        setUrl("");
        setSubject("");
        setAdding(false);
      },
    );
  return (
    <Card
      title="Saved links"
      action={
        !adding && (
          <Button onClick={() => setAdding(true)}>
            <Plus size={15} /> Link
          </Button>
        )
      }
    >
      <ErrorNote error={error} />
      {adding && (
        <div className={FORM}>
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Name" className={FIELD} aria-label="Name" autoFocus />
          <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" className={FIELD} aria-label="Address" />
          <input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Subject (optional)" className={FIELD} aria-label="Subject" />
          <div className="flex gap-2">
            <Button variant="primary" onClick={add}>
              Save
            </Button>
            <Button onClick={() => setAdding(false)}>Cancel</Button>
          </div>
        </div>
      )}
      {data?.length ? (
        <ul className="mb-3 flex flex-col gap-1.5">
          {data.map((r) => (
            <li key={r.id} className="flex items-center gap-3 rounded-xl bg-sunken px-3 py-2.5 text-[13px]">
              <Link2 size={14} className="shrink-0 text-muted" aria-hidden />
              <button type="button" onClick={() => run(() => api.openUrl(r.url))} className="min-w-0 flex-1 text-left hover:text-focus-ink">
                <span className="block truncate">{r.title}</span>
                <span className="block truncate text-[11px] text-muted">{r.url.replace(/^https?:\/\//, "").replace(/\/.*$/, "")}</span>
              </button>
              {r.subject && <span className="hidden shrink-0 text-xs text-muted sm:block">{r.subject}</span>}
              <button type="button" onClick={() => run(() => api.deleteResource(r.id))} className="rounded-lg p-1 text-muted hover:text-distraction-ink" aria-label={`Remove ${r.title}`}>
                <Trash2 size={14} />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        !adding && <p className="mb-2 text-sm text-muted">No saved links yet.</p>
      )}
      <p className="text-[11px] text-muted">Course pages, videos and docs you keep coming back to. Opens in your browser.</p>
    </Card>
  );
}

// ------------------------------------------------------------- sessions

function RecentSessions({ history, appSecs }: { history: FocusRecord[]; appSecs: number }) {
  const list = history
    .filter((r) => r.mode === "study")
    .sort((a, b) => b.start.localeCompare(a.start))
    .slice(0, 4);
  const tag = (r: FocusRecord) => (r.completed ? "completed" : r.paused ? "paused" : "ended early");
  return (
    <Card
      title="Recent sessions"
      action={
        <button type="button" onClick={() => openPage("focus")} className="text-xs text-focus-ink hover:underline">
          All sessions
        </button>
      }
    >
      {list.length === 0 ? (
        <p className="text-sm text-muted">No study sessions yet.</p>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {list.map((r) => (
            <li key={r.id} className="flex items-center gap-3 text-[13px]">
              <span className="min-w-0 flex-1">
                <span className="block truncate">{r.label}</span>
                <span className="block truncate text-xs text-muted">
                  {r.subject ? `${r.subject} · ` : ""}
                  {dayLabel(r.day)} {clock(r.start)}
                </span>
              </span>
              <span className="tabular">{fmtDuration(r.actualSecs)}</span>
              <span className={cx("rounded-full px-2 py-0.5 text-[11px]", r.completed ? "bg-ok-soft text-ok-ink" : "bg-distraction-soft text-distraction-ink")}>{tag(r)}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-xs text-muted">Study apps and sites today: {fmtDuration(appSecs)}</p>
    </Card>
  );
}

// ----------------------------------------------------------------- page

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div title={hint}>
      <p className="text-xs text-muted">{label}</p>
      <p className="tabular mt-0.5 font-display text-[22px] font-semibold">{value}</p>
    </div>
  );
}

/** Subjects, tasks, challenges and study time on one page (#115). */
export default function Study() {
  const { data, error } = useLoad(() => api.focus("study"), [], 5000);
  const study = useLoad(() => api.study(), [], 30000);
  const apps = useLoad(() => api.studyTime(), [], 60000);
  // LeetCode challenges are for computers (#107).
  const platform = usePlatform();
  const phone = platform === null || isPhone(platform);
  const d = study.data;
  const streak = d?.streakDays ?? 0;

  return (
    <>
      <PageHeader
        title="Study"
        className="mb-5"
        rowClassName="items-center gap-x-8 gap-y-4"
        titleClassName="flex-1 basis-full sm:basis-48"
        controls={
          <>
            <Stat label="Today" value={fmtDuration(d?.todaySecs ?? 0)} />
            <Stat label="This week" value={fmtDuration(d?.weekSecs ?? 0)} />
            <Stat label="Streak" value={`${streak} ${streak === 1 ? "day" : "days"}`} hint={`10 minutes a day · best ${d?.bestStreak ?? 0}`} />
            {!data?.active && (
              <button
                type="button"
                onClick={() => newSession("study")}
                className="inline-flex h-11 items-center gap-2 rounded-xl bg-focus px-5 text-sm font-semibold text-on-focus hover:brightness-110"
              >
                <Play size={15} /> Start studying
              </button>
            )}
          </>
        }
      />
      <ErrorNote error={error ?? study.error} />
      {data?.active && (
        <div className="mb-5">
          <RunningBanner f={data.active} />
        </div>
      )}

      {d && (
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
          <div className="flex min-w-0 flex-col gap-5 lg:col-span-7">
            <Subjects d={d} reload={study.reload} />
            <Tasks d={d} reload={study.reload} />
            {!phone && <Challenges onChange={study.reload} />}
          </div>
          <div className="flex min-w-0 flex-col gap-5 lg:col-span-5">
            <TwoWeeks d={d} />
            <ManualTime d={d} reload={study.reload} />
            <Resources />
            <RecentSessions history={data?.history ?? []} appSecs={apps.data?.[0] ?? 0} />
          </div>
        </div>
      )}
    </>
  );
}
