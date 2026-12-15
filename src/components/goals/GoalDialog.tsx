import { useState } from "react";
import { api } from "../../lib/api";
import { fmtDuration } from "../../lib/format";
import { useLoad } from "../../lib/hooks";
import { usePhoneLayout } from "../../lib/nav";
import type { GoalKind, GoalStatus } from "../../lib/types";
import { Button, ConfirmButton, Dialog, ErrorNote, FIELD, Toggle, cx } from "../ui";
import { GoalRow } from "./GoalRow";

/** The five kinds, in the order the editor shows them (#112). */
const KINDS: { kind: GoalKind; name: string; chip: string; desc: string }[] = [
  { kind: "max_screen", name: "Screen time under", chip: "Screen under", desc: "All your screen time, on every device" },
  { kind: "min_category", name: "At least, in a category", chip: "Category at least", desc: "For example 2h on Education" },
  { kind: "max_category", name: "At most, in a category", chip: "Category at most", desc: "For example Social Media under 30m" },
  { kind: "min_focus_sessions", name: "Focus sessions", chip: "Focus sessions", desc: "Finish this many sessions a day" },
  { kind: "custom", name: "To-do", chip: "To-do", desc: "Something to tick off yourself" },
];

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

function toDraft(g: GoalStatus | undefined, newKind: GoalKind): Draft {
  if (!g) return { id: null, kind: newKind, categoryId: null, title: "", hours: 2, minutes: 0, count: 3, enabled: true };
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
export function GoalDialog({
  goal,
  newKind = "min_category",
  reminder,
  onClose,
  onSaved,
}: {
  goal?: GoalStatus;
  /** The kind a new goal starts on. */
  newKind?: GoalKind;
  reminder: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [d, setD] = useState(() => toDraft(goal, newKind));
  const phone = usePhoneLayout();
  const field = cx(FIELD, phone && "h-12!");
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
        <div className={phone ? "flex flex-wrap gap-1.5" : "grid grid-cols-1 gap-2.5 sm:grid-cols-2"}>
          {KINDS.map((k) => (
            <label
              key={k.kind}
              className={cx(
                "cursor-pointer border has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-focus",
                phone ? "flex h-11 items-center rounded-full px-3.5 text-[13px]" : "rounded-[14px] p-3.5",
                d.kind === k.kind ? "border-focus bg-focus-soft/50" : "border-line-strong hover:bg-sunken",
              )}
            >
              <input type="radio" name="goal-kind" value={k.kind} checked={d.kind === k.kind} onChange={() => setD({ ...d, kind: k.kind })} className="sr-only" />
              {phone ? (
                k.chip
              ) : (
                <>
                  <span className="block text-sm font-medium">{k.name}</span>
                  <span className="mt-0.5 block text-xs text-muted">{k.desc}</span>
                </>
              )}
            </label>
          ))}
        </div>
        {phone && <p className="text-xs text-muted">{KINDS.find((k) => k.kind === d.kind)?.desc}</p>}
      </fieldset>

      <div className="flex flex-wrap items-end gap-4">
        <label className="flex min-w-[200px] flex-1 flex-col gap-2">
          <span className="text-xs uppercase tracking-wide text-muted">{isCustom ? "To-do" : "Name (optional)"}</span>
          <input
            value={d.title}
            maxLength={120}
            placeholder={isCustom ? "Read 20 pages" : needsCategory ? "Coding, Reading…" : ""}
            onChange={(e) => setD({ ...d, title: e.target.value })}
            className={field}
          />
        </label>
        {needsCategory && (
          <label className="flex min-w-[200px] flex-1 flex-col gap-2">
            <span className="text-xs uppercase tracking-wide text-muted">Category</span>
            <select value={d.categoryId ?? ""} onChange={(e) => setD({ ...d, categoryId: e.target.value ? Number(e.target.value) : null })} className={field}>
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
            <input type="number" min={1} max={20} value={d.count} onChange={(e) => setD({ ...d, count: clampInt(e.target.value, 1, 20) })} className={cx(field, "w-20")} />
          </label>
        )}
        {!isCustom && !isCount && (
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-xs uppercase tracking-wide text-muted">{amountLabel}</legend>
            <div className="flex items-center gap-2 text-sm">
              <input type="number" min={0} max={23} value={d.hours} onChange={(e) => setD({ ...d, hours: clampInt(e.target.value, 0, 23) })} className={cx(field, "w-16")} aria-label="Hours" />
              <span className="text-muted">h</span>
              <input type="number" min={0} max={59} step={5} value={d.minutes} onChange={(e) => setD({ ...d, minutes: clampInt(e.target.value, 0, 59) })} className={cx(field, "w-16")} aria-label="Minutes" />
              <span className="text-muted">min a day</span>
            </div>
          </fieldset>
        )}
      </div>
      {needsCategory && <p className="-mt-3 text-xs text-muted">Counts apps and websites in this category; browser time counts by website.</p>}

      <div className="flex items-center gap-3.5">
        {/* The switch is small: phones get a bigger area to tap around it. */}
        <span className={cx("flex shrink-0", phone && "[&>button]:after:absolute [&>button]:after:-inset-2.5")}>
          <Toggle label="Goal on" checked={d.enabled} onChange={(on) => setD({ ...d, enabled: on })} />
        </span>
        <div className="flex-1">
          <p className="m-0">Goal on</p>
          <p className="m-0 mt-0.5 text-xs leading-relaxed text-muted">
            Counts every synced device. A reminder about unfinished goals comes once a day{reminder ? `, at ${reminder}` : ""}; the time is in Settings.
          </p>
        </div>
      </div>

      {goal &&
        (phone && goal.byDevice.length > 1 ? (
          <section aria-label="Today per device" className="rounded-3xl bg-sunken p-4">
            <h2 className="text-[13px] font-semibold text-muted">Today per device</h2>
            <ul>
              {goal.byDevice.map((dev) => (
                <li key={dev.name} className="flex min-h-11 items-center gap-3 text-sm">
                  <span className="min-w-0 flex-1 truncate">{dev.name}</span>
                  <span className="tabular text-[13px] text-muted">{goal.kind === "min_focus_sessions" ? dev.current : fmtDuration(dev.current)}</span>
                </li>
              ))}
            </ul>
          </section>
        ) : (
          <div className="flex flex-col gap-1.5 rounded-[14px] bg-sunken px-4 py-3.5 text-[13px]">
            <span>On Today now</span>
            {/* Phones tick a to-do on its row, so a box here would do nothing. */}
            {phone && goal.kind === "custom" ? (
              <span className="break-words">{`${goal.label}: ${goal.state === "achieved" ? "done" : "not done yet"}`}</span>
            ) : (
              <GoalRow g={goal} onToggle={() => {}} />
            )}
          </div>
        ))}

      <div className={phone ? "flex flex-col gap-3.5 [&_button]:h-12 [&_button]:w-full" : "flex flex-wrap items-center gap-2.5 border-t border-line pt-5"}>
        <Button variant="primary" onClick={save}>
          Save goal
        </Button>
        {/* Phones close the sheet with its X or a tap outside. */}
        {!phone && <Button onClick={onClose}>Cancel</Button>}
        {goal && (
          <div className={phone ? undefined : "ml-auto"}>
            <ConfirmButton label={phone ? "Delete goal" : "Delete…"} confirmLabel="Delete goal" tone={phone ? "danger" : "secondary"} onConfirm={remove} />
          </div>
        )}
      </div>
    </Dialog>
  );
}
