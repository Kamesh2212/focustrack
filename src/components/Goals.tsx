import { useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { api } from "../lib/api";
import { useBackToClose, useLoad } from "../lib/hooks";
import { usePhoneLayout } from "../lib/nav";
import type { GoalStatus } from "../lib/types";
import { Button, Empty, ErrorNote, FIELD, cx } from "./ui";
import { GoalDialog } from "./goals/GoalDialog";
import { GoalRow, PhoneGoalRow } from "./goals/GoalRow";

/**
 * Today's goals (#112): progress, tick off to-dos, add a to-do in one line,
 * and the editor for everything else (on/off and delete included).
 */
export function GoalManager() {
  const { data, error, reload } = useLoad(() => api.goals(), [], 30000);
  const settings = useLoad(() => api.settings(), []);
  const [editing, setEditing] = useState<{ goal?: GoalStatus } | null>(null);
  const [quick, setQuick] = useState("");
  const phone = usePhoneLayout();
  // Phones: Back closes the editor, not the page.
  const sheet = useBackToClose(() => setEditing(null));
  const edit = (next: { goal?: GoalStatus }) => {
    if (phone) sheet.show();
    setEditing(next);
  };
  const closeEditor = () => (phone ? sheet.back() : setEditing(null));
  const goals = [...(data ?? [])].sort((a, b) => Number(b.enabled) - Number(a.enabled));
  const on = goals.filter((g) => g.enabled);
  const done = on.filter((g) => g.state === "achieved").length;

  const toggle = async (g: GoalStatus) => {
    await api.toggleGoal(g.id);
    reload();
  };
  const addQuick = async () => {
    const title = quick.trim();
    if (!title) return;
    await api.setGoal({ id: null, kind: "custom", categoryId: null, target: 0, enabled: true, title });
    setQuick("");
    reload();
  };

  return (
    <div className={cx("flex flex-col gap-3.5", phone && "[&>button]:h-11 [&>form>button]:h-11 [&>form>input]:h-11")}>
      {on.length > 0 && <p className="-mt-2 text-xs text-muted">{done} of {on.length} done</p>}
      <ErrorNote error={error} />
      {goals.length === 0 ? (
        <Empty>No goals yet. Try “2h on Education”, “Social Media under 30m” or a to-do like “Read 20 pages”.</Empty>
      ) : (
        <ul className={cx("flex flex-col", phone ? "gap-1.5" : "gap-3.5")}>
          {goals.map((g) => (
            <li key={g.id} className={cx("group flex items-start gap-2", !g.enabled && "opacity-50")}>
              {phone ? (
                <div className="min-w-0 flex-1">
                  <PhoneGoalRow g={g} onToggle={toggle} onEdit={() => edit({ goal: g })} />
                </div>
              ) : (
                <>
                  <div className="min-w-0 flex-1">
                    <GoalRow g={g} onToggle={toggle} />
                    {!g.enabled && <span className="text-[11px] text-muted">Off</span>}
                  </div>
                  <button
                    type="button"
                    onClick={() => edit({ goal: g })}
                    className="rounded-lg p-1 text-muted opacity-60 hover:text-ink group-hover:opacity-100 focus-visible:opacity-100"
                    aria-label={`Edit goal: ${g.label}`}
                  >
                    <Pencil size={14} />
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void addQuick();
        }}
      >
        <input value={quick} maxLength={120} onChange={(e) => setQuick(e.target.value)} placeholder="Add a to-do for today" className={cx(FIELD, "h-9 min-w-0 flex-1")} aria-label="New to-do" />
        <Button onClick={addQuick} disabled={!quick.trim()}>
          Add
        </Button>
      </form>
      <Button onClick={() => edit({})}>
        <Plus size={15} /> Add goal
      </Button>
      {editing && (
        <GoalDialog
          goal={editing.goal}
          reminder={settings.data?.goalReminder ?? ""}
          onClose={closeEditor}
          onSaved={() => {
            closeEditor();
            reload();
          }}
        />
      )}
    </div>
  );
}
