import { useState } from "react";
import { BookOpen, CheckCircle2, Circle, ExternalLink, Pencil, Plus, Trash2 } from "lucide-react";
import { api } from "../lib/api";
import { useLoad } from "../lib/hooks";
import { clock, dayLabel, fmtDuration, today, weekdayShort } from "../lib/format";
import type { StudyData, StudyEntry, StudySubject, StudyTask } from "../lib/types";
import { Button, Card, Empty, ErrorNote, PageHeader, Segmented, cx } from "../components/ui";
import { ActiveSession } from "../components/session/ActiveSession";
import { SessionStarter, type Preset } from "../components/session/SessionStarter";
import { Challenges } from "../components/Challenges";
import { isPhone, usePlatform } from "../lib/platform";
import { Numbers } from "../components/Numbers";
import { NotesPanel } from "../components/NotesPanel";
import { SessionHistory } from "./Focus";
import { FocusMusicCard } from "../components/FocusMusic";

const STUDY_PRESETS: Preset[] = [
  { id: "pomodoro", title: "Pomodoro", desc: "4 × 25 min with short breaks", plan: { label: "Study", focusMins: 25, breakMins: 5, longBreakMins: 15, rounds: 4 } },
  { id: "50", title: "50 minutes", desc: "One focused block", plan: { label: "Study", focusMins: 50, breakMins: 0, longBreakMins: 0, rounds: 1 } },
  { id: "90", title: "90-minute session", desc: "Long, deep study", plan: { label: "Study", focusMins: 90, breakMins: 0, longBreakMins: 0, rounds: 1 } },
  { id: "custom", title: "Custom", desc: "Your own length and breaks", plan: { label: "Study", focusMins: 45, breakMins: 10, longBreakMins: 0, rounds: 2 } },
];

const COLORS = ["#14b8a6", "#6366f1", "#0ea5e9", "#10b981", "#f59e0b", "#ef4444", "#ec4899", "#8b5cf6"];
const ICONS = ["📘", "💻", "📐", "🧪", "🌍", "📖", "🎓", "🧠", "🎵", "🏛️"];
const field = "rounded-md border border-slate-200 bg-white px-2 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900";

type Props = { d: StudyData; reload: () => void };

function SubjectTag({ s }: { s: StudySubject | undefined }) {
  if (!s) return <span className="text-slate-500">No subject</span>;
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: s.color }} />
      {s.icon} {s.name}
    </span>
  );
}

function SubjectSelect({ d, value, onChange }: { d: StudyData; value: string | null; onChange: (id: string | null) => void }) {
  return (
    <select value={value ?? ""} onChange={(e) => onChange(e.target.value || null)} className={cx(field, "w-full")} aria-label="Subject">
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
      <span className="flex gap-1.5">
        <Button variant="danger" onClick={onDelete}>Delete</Button>
        <Button onClick={() => setSure(false)}>Keep</Button>
      </span>
    );
  }
  return (
    <span className="flex">
      <button onClick={onEdit} className="rounded p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label={`Edit ${name}`}>
        <Pencil size={14} />
      </button>
      <button onClick={() => setSure(true)} className="rounded p-1.5 text-slate-500 hover:text-rose-600" aria-label={`Delete ${name}`}>
        <Trash2 size={14} />
      </button>
    </span>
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
      {edit && (
        <div className="mb-4 space-y-3 rounded-lg border border-slate-200 p-3 text-sm dark:border-slate-700">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label>
              <span className="mb-1 block text-slate-500">Name</span>
              <input value={edit.name} maxLength={60} placeholder="e.g. Maths" onChange={(e) => setEdit({ ...edit, name: e.target.value })} className={cx(field, "w-full")} autoFocus />
            </label>
            <label>
              <span className="mb-1 block text-slate-500">Weekly goal in hours (optional)</span>
              <input
                type="number"
                min={0}
                max={168}
                step={0.5}
                value={edit.weeklyGoalMins === null ? "" : edit.weeklyGoalMins / 60}
                onChange={(e) => setEdit({ ...edit, weeklyGoalMins: Number(e.target.value) > 0 ? Math.round(Number(e.target.value) * 60) : null })}
                className={cx(field, "w-full")}
              />
            </label>
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Colour">
            {COLORS.map((c) => (
              <button key={c} onClick={() => setEdit({ ...edit, color: c })} aria-label={`Colour ${c}`} aria-pressed={edit.color === c} className={cx("h-7 w-7 rounded-full", edit.color === c && "ring-2 ring-slate-500 ring-offset-2 dark:ring-offset-slate-900")} style={{ background: c }} />
            ))}
          </div>
          <div className="flex flex-wrap gap-1" role="group" aria-label="Icon">
            {ICONS.map((i) => (
              <button key={i} onClick={() => setEdit({ ...edit, icon: i })} aria-pressed={edit.icon === i} className={cx("h-8 w-8 rounded-md", edit.icon === i && "bg-indigo-100 dark:bg-indigo-950")}>
                {i}
              </button>
            ))}
          </div>
          {edit.id && (
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={edit.archived} onChange={(e) => setEdit({ ...edit, archived: e.target.checked })} />
              Archived (keeps its time, hidden when starting a session)
            </label>
          )}
          <div className="flex gap-2">
            <Button variant="primary" onClick={() => run(() => api.saveSubject(edit), () => setEdit(null))}>Save</Button>
            <Button onClick={() => setEdit(null)}>Cancel</Button>
          </div>
        </div>
      )}
      {d.subjects.length === 0 && !edit ? (
        <Empty>Add what you're learning: maths, a language, programming…</Empty>
      ) : (
        <ul className="divide-y divide-slate-100 dark:divide-slate-800/60">
          {d.subjects.map((s) => {
            const goal = s.weeklyGoalMins ? s.weeklyGoalMins * 60 : 0;
            return (
              <li key={s.id} className={cx("flex items-center gap-3 py-2.5 text-sm", s.archived && "opacity-50")}>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">
                    <SubjectTag s={s} />
                  </div>
                  <div className="tabular mt-0.5 text-xs text-slate-500">
                    {fmtDuration(s.weekSecs)}
                    {goal > 0 && ` of ${fmtDuration(goal)}`} this week · {fmtDuration(s.totalSecs)} in all
                  </div>
                  {goal > 0 && (
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div className="h-full rounded-full" style={{ background: s.color, width: `${Math.min(100, (s.weekSecs / goal) * 100)}%` }} />
                    </div>
                  )}
                </div>
                <RowButtons name={s.name} onEdit={() => setEdit({ id: s.id, name: s.name, color: s.color, icon: s.icon, weeklyGoalMins: s.weeklyGoalMins, archived: s.archived })} onDelete={() => run(() => api.deleteStudy("subject", s.id))} />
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

function Tasks({ d, reload }: Props) {
  const { error, run } = useSave(reload);
  const [edit, setEdit] = useState<TaskDraft | null>(null);
  const [showDone, setShowDone] = useState(false);
  const open = d.tasks.filter((t) => !t.doneAt).sort((a, b) => (a.due ?? "9").localeCompare(b.due ?? "9") || a.title.localeCompare(b.title));
  const done = d.tasks.filter((t) => t.doneAt).sort((a, b) => b.doneAt!.localeCompare(a.doneAt!));
  const draft = (t: StudyTask): TaskDraft => ({ id: t.id, subjectId: t.subjectId, title: t.title, due: t.due, notes: t.notes, doneAt: t.doneAt });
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
      {edit && (
        <div className="mb-4 space-y-3 rounded-lg border border-slate-200 p-3 text-sm dark:border-slate-700">
          <input value={edit.title} maxLength={120} placeholder="What do you want to learn or finish?" onChange={(e) => setEdit({ ...edit, title: e.target.value })} className={cx(field, "w-full")} aria-label="Task" autoFocus />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <SubjectSelect d={d} value={edit.subjectId} onChange={(subjectId) => setEdit({ ...edit, subjectId })} />
            <input type="date" value={edit.due ?? ""} onChange={(e) => setEdit({ ...edit, due: e.target.value || null })} className={field} aria-label="Deadline (optional)" />
          </div>
          <textarea value={edit.notes} maxLength={4000} rows={3} placeholder="Notes and links (optional)" onChange={(e) => setEdit({ ...edit, notes: e.target.value })} className={cx(field, "w-full")} aria-label="Notes" />
          <div className="flex gap-2">
            <Button variant="primary" onClick={() => run(() => api.saveTask(edit), () => setEdit(null))}>Save</Button>
            <Button onClick={() => setEdit(null)}>Cancel</Button>
          </div>
        </div>
      )}
      {open.length === 0 && !edit && <Empty>{done.length ? "All done." : "No tasks yet. Add one, and pick it when you start studying."}</Empty>}
      <ul className="divide-y divide-slate-100 dark:divide-slate-800/60">
        {[...open, ...(showDone ? done : [])].map((t) => (
          <li key={t.id} className="flex items-start gap-3 py-2.5 text-sm">
            <button
              onClick={() => run(() => api.saveTask({ ...draft(t), doneAt: t.doneAt ? null : today() }))}
              aria-label={t.doneAt ? `Mark ${t.title} as not done` : `Mark ${t.title} as done`}
              className="mt-0.5"
            >
              {t.doneAt ? <CheckCircle2 size={18} className="text-emerald-500" /> : <Circle size={18} className="text-slate-400" />}
            </button>
            <div className="min-w-0 flex-1">
              <div className={cx("font-medium", t.doneAt && "text-slate-500 line-through")}>{t.title}</div>
              <div className="flex flex-wrap gap-x-3 text-xs text-slate-500">
                {t.subjectId && <SubjectTag s={d.subjects.find((s) => s.id === t.subjectId)} />}
                {t.due && !t.doneAt && <span className={cx(t.due < today() && "font-medium text-rose-600 dark:text-rose-400")}>{t.due < today() ? "Overdue: " : "Due "}{dayLabel(t.due)}</span>}
                {t.totalSecs > 0 && <span className="tabular">{fmtDuration(t.totalSecs)} studied</span>}
              </div>
              {t.notes && <p className="mt-1 whitespace-pre-wrap break-words text-xs text-slate-500">{t.notes}</p>}
            </div>
            <RowButtons name={t.title} onEdit={() => setEdit(draft(t))} onDelete={() => run(() => api.deleteStudy("task", t.id))} />
          </li>
        ))}
      </ul>
      {done.length > 0 && (
        <button onClick={() => setShowDone(!showDone)} className="mt-2 text-xs text-indigo-600 hover:underline dark:text-indigo-400">
          {showDone ? "Hide finished tasks" : `Show ${done.length} finished`}
        </button>
      )}
    </Card>
  );
}

// ----------------------------------------------------------------- time

type EntryDraft = { id: string; day: string; from: string; to: string; subjectId: string | null; taskId: string | null; note: string };

function ManualTime({ d, reload }: Props) {
  const { error, run } = useSave(reload);
  const [edit, setEdit] = useState<EntryDraft | null>(null);
  const save = (x: EntryDraft) => {
    // An end before the start means it went past midnight.
    const [y, m, day] = x.day.split("-").map(Number);
    const n = new Date(y, m - 1, day + (x.to < x.from ? 1 : 0));
    const endDay = `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}-${String(n.getDate()).padStart(2, "0")}`;
    return api.saveEntry({ id: x.id, start: `${x.day} ${x.from}:00`, end: `${endDay} ${x.to}:00`, subjectId: x.subjectId, taskId: x.taskId, note: x.note });
  };
  const draft = (e: StudyEntry): EntryDraft => ({ id: e.id, day: e.start.slice(0, 10), from: e.start.slice(11, 16), to: e.end.slice(11, 16), subjectId: e.subjectId, taskId: e.taskId, note: e.note });
  return (
    <Card
      title="Time added by hand"
      action={
        !edit && (
          <Button onClick={() => setEdit({ id: "", day: today(), from: "", to: "", subjectId: null, taskId: null, note: "" })}>
            <Plus size={15} /> Add time
          </Button>
        )
      }
    >
      <p className="mb-3 text-sm text-slate-500">For a book, a class, or anything away from your devices. Time that was tracked already isn't counted twice.</p>
      <ErrorNote error={error} />
      {edit && (
        <div className="mb-4 space-y-3 rounded-lg border border-slate-200 p-3 text-sm dark:border-slate-700">
          <div className="flex flex-wrap items-center gap-2">
            <input type="date" max={today()} value={edit.day} onChange={(e) => setEdit({ ...edit, day: e.target.value })} className={field} aria-label="Day" />
            <input type="time" value={edit.from} onChange={(e) => setEdit({ ...edit, from: e.target.value })} className={field} aria-label="From" />
            <span className="text-slate-500">to</span>
            <input type="time" value={edit.to} onChange={(e) => setEdit({ ...edit, to: e.target.value })} className={field} aria-label="To" />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <SubjectSelect d={d} value={edit.subjectId} onChange={(subjectId) => setEdit({ ...edit, subjectId, taskId: null })} />
            <select value={edit.taskId ?? ""} onChange={(e) => setEdit({ ...edit, taskId: e.target.value || null })} className={field} aria-label="Task">
              <option value="">No task</option>
              {d.tasks.filter((t) => t.id === edit.taskId || (!t.doneAt && (!edit.subjectId || t.subjectId === edit.subjectId))).map((t) => (
                <option key={t.id} value={t.id}>{t.title}</option>
              ))}
            </select>
          </div>
          <input value={edit.note} maxLength={500} placeholder="Note (optional)" onChange={(e) => setEdit({ ...edit, note: e.target.value })} className={cx(field, "w-full")} aria-label="Note" />
          <div className="flex gap-2">
            <Button variant="primary" onClick={() => run(() => save(edit), () => setEdit(null))}>Save</Button>
            <Button onClick={() => setEdit(null)}>Cancel</Button>
          </div>
        </div>
      )}
      {d.entries.length === 0 && !edit ? (
        <Empty>Nothing added by hand.</Empty>
      ) : (
        <ul className="max-h-96 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800/60">
          {d.entries.map((e) => {
            const full = (new Date(e.end.replace(" ", "T")).getTime() - new Date(e.start.replace(" ", "T")).getTime()) / 1000;
            return (
              <li key={e.id} className="flex items-center gap-3 py-2 text-sm">
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">
                    <SubjectTag s={d.subjects.find((s) => s.id === e.subjectId)} />
                  </div>
                  <div className="truncate text-xs text-slate-500">
                    {dayLabel(e.start.slice(0, 10))} · {clock(e.start)}–{clock(e.end)}
                    {e.note && ` · ${e.note}`}
                  </div>
                </div>
                <div className="tabular text-right">
                  {fmtDuration(e.countedSecs)}
                  {e.countedSecs < full && <div className="text-xs text-slate-500">of {fmtDuration(full)}</div>}
                </div>
                <RowButtons name="entry" onEdit={() => setEdit(draft(e))} onDelete={() => run(() => api.deleteStudy("entry", e.id))} />
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

/** The last two weeks: tracked time, and time added by hand on top. */
function TwoWeeks({ d }: { d: StudyData }) {
  const max = Math.max(1800, ...d.days.map((x) => x.trackedSecs + x.manualSecs));
  return (
    <Card title="Last 14 days">
      <div className="flex h-36 items-end gap-1">
        {d.days.map((x) => (
          <div key={x.day} className="flex h-full min-w-0 flex-1 flex-col justify-end" title={`${dayLabel(x.day)}: ${fmtDuration(x.trackedSecs)} tracked, ${fmtDuration(x.manualSecs)} by hand`}>
            <div className="rounded-t-sm bg-amber-400" style={{ height: `${(x.manualSecs / max) * 82}%` }} />
            <div className="bg-teal-500" style={{ height: `${(x.trackedSecs / max) * 82}%` }} />
            <div className="mt-1 truncate text-center text-[10px] text-slate-500">{weekdayShort(x.day).slice(0, 2)}</div>
          </div>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-5 text-xs text-slate-500">
        <span><span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-teal-500" />Tracked {fmtDuration(d.weekTrackedSecs)} this week</span>
        <span><span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-amber-400" />By hand {fmtDuration(d.weekManualSecs)} this week</span>
      </div>
    </Card>
  );
}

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
        <div className="mb-3 grid grid-cols-1 gap-2 text-sm sm:grid-cols-[1fr_1.5fr_0.8fr_auto]">
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Name" className={field} />
          <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" className={field} />
          <input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Subject (optional)" className={field} />
          <div className="flex gap-2">
            <Button variant="primary" onClick={add}>Save</Button>
            <Button onClick={() => setAdding(false)}>Cancel</Button>
          </div>
        </div>
      )}
      {!data?.length ? (
        <Empty>No saved links yet.</Empty>
      ) : (
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {data.map((r) => (
            <li key={r.id} className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-700">
              <button onClick={() => run(() => api.openUrl(r.url))} className="flex min-w-0 flex-1 items-center gap-2 text-left">
                <BookOpen size={15} className="shrink-0 text-teal-500" />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">{r.title}</span>
                  <span className="block truncate text-xs text-slate-500">{r.subject ? `${r.subject} · ` : ""}{r.url.replace(/^https?:\/\//, "")}</span>
                </span>
                <ExternalLink size={13} className="ml-auto shrink-0 text-slate-400" />
              </button>
              <button onClick={() => run(() => api.deleteResource(r.id))} className="rounded p-1 text-slate-400 hover:text-rose-600" aria-label={`Remove ${r.title}`}>
                <Trash2 size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

type Tab = "study" | "challenges" | "tasks" | "subjects" | "time" | "notes";

export default function Study() {
  const { data, error, reload } = useLoad(() => api.focus("study"), [], 5000);
  const study = useLoad(() => api.study(), [], 30000);
  const apps = useLoad(() => api.studyTime(), [], 60000);
  const notebooks = useLoad(() => api.notebooks(), []);
  const [tab, setTab] = useState<Tab>("study");
  const [notebook, setNotebook] = useState("");
  // LeetCode challenges are for computers (#107).
  const platform = usePlatform();
  const phone = platform === null || isPhone(platform);
  const d = study.data;
  const refresh = () => {
    reload();
    study.reload();
  };
  const names = d?.subjects.filter((s) => !s.archived).map((s) => s.name) ?? [];
  const books = [...new Set([...names, ...(notebooks.data?.map((n) => n.name) ?? []), "General"])];
  const activeSubject = data?.active?.mode === "study" ? data.active.subject ?? "" : "";
  const notesFor = notebook || activeSubject || books[0];

  return (
    <>
      <PageHeader title="Study" subtitle="Study, and see where your learning time goes." />
      <ErrorNote error={error ?? study.error} />
      <div className="mb-4 overflow-x-auto">
        <Segmented<Tab>
          value={tab}
          onChange={setTab}
          options={[
            { value: "study", label: "Study" },
            ...(phone ? [] : [{ value: "challenges" as const, label: "LeetCode" }]),
            { value: "tasks", label: "Tasks" },
            { value: "subjects", label: "Subjects" },
            { value: "time", label: "Time" },
            { value: "notes", label: "Notes" },
          ]}
        />
      </div>

      {tab === "study" && (
        <>
          <Numbers
            items={[
              { label: "Today", value: fmtDuration(d?.todaySecs ?? 0) },
              { label: "This week", value: fmtDuration(d?.weekSecs ?? 0) },
              { label: "Streak", value: `${d?.streakDays ?? 0} ${d?.streakDays === 1 ? "day" : "days"}`, hint: `10 minutes a day · best ${d?.bestStreak ?? 0}` },
            ]}
          />
          <Card className="mt-4" title={data?.active ? (data.active.mode === "study" ? "Studying" : "A focus session is running") : "Start studying"}>
            {data?.active ? (
              <ActiveSession f={data.active} stopPhrase={data.stopPhrase} onChange={refresh} />
            ) : (
              <SessionStarter mode="study" presets={STUDY_PRESETS} defaultProfile="Study Mode" subjects={names} study={d} onStarted={refresh} />
            )}
          </Card>
          <div className="mt-4">
            <FocusMusicCard />
          </div>
        </>
      )}

      {!phone && tab === "challenges" && <Challenges onChange={study.reload} />}
      {d && tab === "tasks" && <Tasks d={d} reload={study.reload} />}
      {d && tab === "subjects" && <Subjects d={d} reload={study.reload} />}
      {d && tab === "time" && (
        <div className="grid grid-cols-1 gap-4">
          <TwoWeeks d={d} />
          <ManualTime d={d} reload={study.reload} />
          <Card
            title="Study sessions"
            action={<span className="text-xs text-slate-500">Study apps and sites today: {fmtDuration(apps.data?.[0] ?? 0)}</span>}
          >
            <SessionHistory items={data?.history ?? []} />
          </Card>
        </div>
      )}
      {tab === "notes" && (
        <div className="grid grid-cols-1 gap-4">
          <Card
            title={`Notes · ${notesFor}`}
            action={
              <select value={notesFor} onChange={(e) => setNotebook(e.target.value)} className={field} aria-label="Subject notebook">
                {books.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            }
          >
            <NotesPanel notebook={notesFor} />
          </Card>
          <Resources />
        </div>
      )}
    </>
  );
}
