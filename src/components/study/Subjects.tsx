import { useState } from "react";
import { Plus } from "lucide-react";
import { api } from "../../lib/api";
import { fmtDuration } from "../../lib/format";
import type { StudySubject } from "../../lib/types";
import { Button, Card, Empty, ErrorNote, FIELD, cx } from "../ui";
import { FORM, RowButtons, useSave, type Props } from "./shared";

const COLORS = ["#8B8CFF", "#5ED3A3", "#F2B66D", "#14b8a6", "#0ea5e9", "#ef4444", "#ec4899", "#8b5cf6"];
const ICONS = ["📘", "💻", "📐", "🧪", "🌍", "📖", "🎓", "🧠", "🎵", "🏛️"];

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

export function Subjects({ d, reload }: Props) {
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
