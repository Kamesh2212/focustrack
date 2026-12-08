import { useState } from "react";
import { Check, Pencil, Plus } from "lucide-react";
import { api } from "../lib/api";
import { useLoad } from "../lib/hooks";
import { fmtDuration } from "../lib/format";
import type { GoalKind, GoalStatus } from "../lib/types";
import { Button, ConfirmButton, Dialog, Empty, ErrorNote, FIELD, Meter, Toggle, cx, type Tone } from "./ui";

/** The five kinds, in the order the editor shows them (#112). */
const KINDS: { kind: GoalKind; name: string; desc: string }[] = [
  { kind: "max_screen", name: "Screen time under", desc: "All your screen time, on every device" },
  { kind: "min_category", name: "At least, in a category", desc: "For example 2h on Education" },
  { kind: "max_category", name: "At most, in a category", desc: "For example Social Media under 30m" },
  { kind: "min_focus_sessions", name: "Focus sessions", desc: "Finish this many sessions a day" },
  { kind: "custom", name: "To-do", desc: "Something to tick off yourself" },
];

function progressText(g: GoalStatus): string {
  if (g.kind === "custom") return g.state === "achieved" ? "Done" : "To do";
  return g.kind === "min_focus_sessions" ? `${g.current} of ${g.target}` : `${fmtDuration(g.current)} of ${fmtDuration(g.target)}`;
}

/** Amber for an "at most" goal that's over or nearly there; green once done. */
function toneOf(g: GoalStatus, pct: number): Tone {
  if (g.state === "exceeded" || (g.kind.startsWith("max") && pct >= 80)) return "distraction";
  return g.state === "achieved" ? "ok" : "focus";
}

function GoalRow({ g, onToggle }: { g: GoalStatus; onToggle: (g: GoalStatus) => void }) {
  if (g.kind === "custom") {
    const done = g.state === "achieved";
    return (
      <label className="flex items-center gap-2.5 text-[13px]">
        <input type="checkbox" checked={done} disabled={!g.enabled} onChange={() => onToggle(g)} className="h-[18px] w-[18px] shrink-0 accent-[var(--ft-focus)]" />
        <span title={g.label} className={cx("truncate", done && "text-muted line-through")}>{g.label}</span>
      </label>
    );
  }
  const pct = Math.min(100, (g.current / Math.max(1, g.target)) * 100);
  const over = g.state === "exceeded";
  return (
    <div>
      <div className="flex items-baseline gap-2 text-[13px]">
        {g.state === "achieved" && <Check size={14} className="shrink-0 self-center text-ok-ink" aria-label="Done" />}
        <span title={g.label} className="truncate">{g.label}</span>
        <span className={cx("tabular ml-auto shrink-0 text-xs", over ? "text-distraction-ink" : "text-muted")}>
          {over ? `${progressText(g)} · over` : progressText(g)}
        </span>
      </div>
      <div className="mt-[7px]">
        <Meter pct={pct} tone={toneOf(g, pct)} />
      </div>
      {g.byDevice.length > 1 && (
        <div className="tabular mt-1 text-[11px] text-muted">
          {g.byDevice.map((d) => `${d.name} ${g.kind === "min_focus_sessions" ? d.current : fmtDuration(d.current)}`).join(" · ")}
        </div>
      )}
    </div>
  );
}

interface Draft {
  id: number | null;
  kind: GoalKind;
  categoryId: number | null;
  title: string;
  hours: number;
  minutes: number;
  count: number;
  enabled: boolean;
}

function toDraft(g?: GoalStatus): Draft {
  if (!g) return { id: null, kind: "min_category", categoryId: null, title: "", hours: 2, minutes: 0, count: 3, enabled: true };
  return {
    id: g.id,
    kind: g.kind,
    categoryId: g.categoryId,
    title: g.title ?? "",
    hours: Math.floor(g.target / 3600),
    minutes: Math.round((g.target % 3600) / 60),
    count: g.kind === "min_focus_sessions" ? g.target : 3,
    enabled: g.enabled,
  };
}

const clampInt = (v: string, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(Number(v)) || 0));

/** The goal editor (#112): kind, category and amount, on/off, a preview, delete. */
function GoalDialog({ goal, reminder, onClose, onSaved }: { goal?: GoalStatus; reminder: string; onClose: () => void; onSaved: () => void }) {
  const [d, setD] = useState(() => toDraft(goal));
  const [error, setError] = useState<string | null>(null);
  const cats = useLoad(() => api.categories(), []);
  const needsCategory = d.kind === "min_category" || d.kind === "max_category";
  const isCount = d.kind === "min_focus_sessions";
  const isCustom = d.kind === "custom";
  const amountLabel = d.kind.startsWith("max") ? "At most" : "At least";

  const save = async () => {
    setError(null);
    if (isCustom && !d.title.trim()) return setError('Describe the to-do, for example "Read 20 pages".');
    if (needsCategory && d.categoryId === null) return setError("Choose a category.");
    const target = isCustom ? 0 : isCount ? d.count : d.hours * 3600 + d.minutes * 60;
    if (!isCustom && !isCount && target < 60) return setError("Set at least 1 minute.");
    try {
      await api.setGoal({ id: d.id, kind: d.kind, categoryId: needsCategory ? d.categoryId : null, target, enabled: d.enabled, title: d.title.trim() || null });
      onSaved();
    } catch (e) {
      setError(String(e).replace(/^Error: /, ""));
    }
  };
  const remove = async () => {
    if (!goal) return;
    try {
      await api.deleteGoal(goal.id);
      onSaved();
    } catch (e) {
      setError(String(e).replace(/^Error: /, ""));
    }
  };

  return (
    <Dialog title={goal ? "Edit goal" : "New goal"} onClose={onClose}>
      <ErrorNote error={error} />
      <fieldset className="flex flex-col gap-2.5">
        <legend className="mb-2.5 text-xs uppercase tracking-wide text-muted">What kind</legend>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {KINDS.map((k) => (
            <label
              key={k.kind}
              className={cx(
                "cursor-pointer rounded-[14px] border p-3.5 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-focus",
                d.kind === k.kind ? "border-focus bg-focus-soft/50" : "border-line-strong hover:bg-sunken",
              )}
            >
              <input type="radio" name="goal-kind" value={k.kind} checked={d.kind === k.kind} onChange={() => setD({ ...d, kind: k.kind })} className="sr-only" />
              <span className="block text-sm font-medium">{k.name}</span>
              <span className="mt-0.5 block text-xs text-muted">{k.desc}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="flex flex-wrap items-end gap-4">
        <label className="flex min-w-[200px] flex-1 flex-col gap-2">
          <span className="text-xs uppercase tracking-wide text-muted">{isCustom ? "To-do" : "Name (optional)"}</span>
          <input
            value={d.title}
            maxLength={120}
            placeholder={isCustom ? "Read 20 pages" : needsCategory ? "Coding, Reading…" : ""}
            onChange={(e) => setD({ ...d, title: e.target.value })}
            className={FIELD}
          />
        </label>
        {needsCategory && (
          <label className="flex min-w-[200px] flex-1 flex-col gap-2">
            <span className="text-xs uppercase tracking-wide text-muted">Category</span>
            <select value={d.categoryId ?? ""} onChange={(e) => setD({ ...d, categoryId: e.target.value ? Number(e.target.value) : null })} className={FIELD}>
              <option value="">Choose…</option>
              {cats.data?.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {isCount && (
          <label className="flex flex-col gap-2">
            <span className="text-xs uppercase tracking-wide text-muted">Sessions a day</span>
            <input type="number" min={1} max={20} value={d.count} onChange={(e) => setD({ ...d, count: clampInt(e.target.value, 1, 20) })} className={cx(FIELD, "w-20")} />
          </label>
        )}
        {!isCustom && !isCount && (
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-xs uppercase tracking-wide text-muted">{amountLabel}</legend>
            <div className="flex items-center gap-2 text-sm">
              <input type="number" min={0} max={23} value={d.hours} onChange={(e) => setD({ ...d, hours: clampInt(e.target.value, 0, 23) })} className={cx(FIELD, "w-16")} aria-label="Hours" />
              <span className="text-muted">h</span>
              <input type="number" min={0} max={59} step={5} value={d.minutes} onChange={(e) => setD({ ...d, minutes: clampInt(e.target.value, 0, 59) })} className={cx(FIELD, "w-16")} aria-label="Minutes" />
              <span className="text-muted">min a day</span>
            </div>
          </fieldset>
        )}
      </div>
      {needsCategory && <p className="-mt-3 text-xs text-muted">Counts apps and websites in this category; browser time counts by website.</p>}

      {goal && (
        <div className="flex flex-col gap-1.5 rounded-[14px] bg-sunken px-4 py-3.5 text-[13px]">
          <span>On Today now</span>
          <GoalRow g={goal} onToggle={() => {}} />
        </div>
      )}

      <div className="flex items-center gap-3.5">
        <Toggle label="Goal on" checked={d.enabled} onChange={(on) => setD({ ...d, enabled: on })} />
        <div className="flex-1">
          <p className="m-0">Goal on</p>
          <p className="m-0 mt-0.5 text-xs leading-relaxed text-muted">
            Counts every synced device. A reminder about unfinished goals comes once a day{reminder ? `, at ${reminder}` : ""}; the time is in Settings.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2.5 border-t border-line pt-5">
        <Button variant="primary" onClick={save}>
          Save goal
        </Button>
        <Button onClick={onClose}>Cancel</Button>
        {goal && (
          <div className="ml-auto">
            <ConfirmButton label="Delete…" confirmLabel="Delete goal" onConfirm={remove} />
          </div>
        )}
      </div>
    </Dialog>
  );
}

/**
 * Today's goals (#112): progress, tick off to-dos, add a to-do in one line,
 * and the editor for everything else (on/off and delete included).
 */
export function GoalManager() {
  const { data, error, reload } = useLoad(() => api.goals(), [], 30000);
  const settings = useLoad(() => api.settings(), []);
  const [editing, setEditing] = useState<{ goal?: GoalStatus } | null>(null);
  const [quick, setQuick] = useState("");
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
    <div className="flex flex-col gap-3.5">
      {on.length > 0 && <p className="-mt-2 text-xs text-muted">{done} of {on.length} done</p>}
      <ErrorNote error={error} />
      {goals.length === 0 ? (
        <Empty>No goals yet. Try “2h on Education”, “Social Media under 30m” or a to-do like “Read 20 pages”.</Empty>
      ) : (
        <ul className="flex flex-col gap-3.5">
          {goals.map((g) => (
            <li key={g.id} className={cx("group flex items-start gap-2", !g.enabled && "opacity-50")}>
              <div className="min-w-0 flex-1">
                <GoalRow g={g} onToggle={toggle} />
                {!g.enabled && <span className="text-[11px] text-muted">Off</span>}
              </div>
              <button
                type="button"
                onClick={() => setEditing({ goal: g })}
                className="rounded-lg p-1 text-muted opacity-60 hover:text-ink group-hover:opacity-100 focus-visible:opacity-100"
                aria-label={`Edit goal: ${g.label}`}
              >
                <Pencil size={14} />
              </button>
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
      <Button onClick={() => setEditing({})}>
        <Plus size={15} /> Add goal
      </Button>
      {editing && (
        <GoalDialog
          goal={editing.goal}
          reminder={settings.data?.goalReminder ?? ""}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            reload();
          }}
        />
      )}
    </div>
  );
}
