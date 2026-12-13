import { usePhoneLayout } from "../../lib/nav";
import { fallbackName } from "../../lib/session";
import { Card, FIELD } from "../ui";
import { LABEL } from "./fields";
import type { SessionForm } from "./useSessionForm";

/** What the session is for: subject and task when studying, its name and goal. */
export function WorkCard({ form }: { form: SessionForm }) {
  const { mode, subject, setSubject, taskId, setTaskId, name, setName, preset, goalText, setGoalText, subjects, tasks, openGoals } = form;
  const phone = usePhoneLayout();
  return (
    <Card title={phone ? "What" : "What you'll work on"}>
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
        {mode === "study" && (
          <label className={LABEL}>
            Subject
            <input
              list="ft-subjects"
              value={subject}
              maxLength={60}
              placeholder="e.g. Maths"
              onChange={(e) => {
                setSubject(e.target.value);
                setTaskId("");
              }}
              className={FIELD}
            />
            <datalist id="ft-subjects">
              {subjects.map((x) => (
                <option key={x.id} value={x.name} />
              ))}
            </datalist>
          </label>
        )}
        {mode === "study" && (
          <label className={LABEL}>
            Task
            <select
              value={taskId}
              onChange={(e) => {
                const t = tasks.find((x) => x.id === e.target.value);
                setTaskId(t?.id ?? "");
                const owner = subjects.find((x) => x.id === t?.subjectId);
                if (owner) setSubject(owner.name);
              }}
              className={FIELD}
            >
              <option value="">{tasks.length ? "No task" : "No open tasks"}</option>
              {tasks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                  {t.due ? ` · due ${t.due}` : ""}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className={LABEL}>
          Session name
          <input value={name} maxLength={80} placeholder={fallbackName(mode, preset, subject)} onChange={(e) => setName(e.target.value)} className={FIELD} />
        </label>
        <label className={LABEL}>
          Goal for this session
          <input list="ft-goals" value={goalText} maxLength={120} placeholder="e.g. Finish the assignment" onChange={(e) => setGoalText(e.target.value)} className={FIELD} />
          <datalist id="ft-goals">
            {openGoals
              .filter((g) => g.kind === "custom")
              .map((g) => (
                <option key={g.id} value={g.label} />
              ))}
          </datalist>
        </label>
      </div>
    </Card>
  );
}
