import { useEffect, useState } from "react";
import { CalendarClock, Moon, Pencil, Plus, Trash2 } from "lucide-react";
import { api } from "../lib/api";
import { logged } from "../lib/logged";
import { useLoad } from "../lib/hooks";
import type { Schedule, ScheduleStatus } from "../lib/types";
import { Button, Card, ErrorNote, Toggle, cx } from "./ui";

// 2024-01-01 was a Monday.
const DAYS = Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(undefined, { weekday: "short" }));
const EVERY = [true, true, true, true, true, true, true];
const WEEKDAYS = [true, true, true, true, true, false, false];

function daysText(days: boolean[]): string {
  if (days.every(Boolean)) return "Every day";
  if (days.join() === WEEKDAYS.join()) return "Weekdays";
  if (days.join() === [false, false, false, false, false, true, true].join()) return "Weekends";
  return DAYS.filter((_, i) => days[i]).join(", ");
}

function blank(profiles: ScheduleStatus["profiles"], template: "bedtime" | "work"): Schedule {
  const study = profiles.find((p) => p.name === "Study Mode") ?? profiles[0];
  return template === "bedtime"
    ? { id: "", name: "Bedtime", start: "22:30", end: "07:00", days: EVERY, profile: study?.uuid ?? null, enabled: true }
    : { id: "", name: "Work hours", start: "09:00", end: "17:00", days: WEEKDAYS, profile: study?.uuid ?? null, enabled: true };
}

/**
 * Schedules (#31): block with a profile at set times, such as bedtime or school
 * hours. They sync to every device; changing one while it blocks takes the phrase.
 */
export function SchedulesCard() {
  const { data: s, reload } = useLoad(() => api.schedules(), [], 30000);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ index: number; draft: Schedule } | null>(null);
  // A change that needs the stop phrase, waiting for it.
  const [pending, setPending] = useState<Schedule[] | null>(null);
  const [phrase, setPhrase] = useState("");

  const save = async (list: Schedule[], withPhrase?: string) => {
    setError(null);
    try {
      await api.setSchedules(list, withPhrase);
      setEditing(null);
      setPending(null);
      reload();
    } catch (e) {
      const msg = String(e);
      if (msg.includes("I want to stop") && withPhrase === undefined) {
        setPending(list);
        setPhrase("");
      } else {
        setError(msg);
      }
    }
  };

  if (!s) return null;
  const field = "rounded-md border border-slate-200 bg-white px-2 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900";
  const profileName = (uuid: string | null) => s.profiles.find((p) => p.uuid === uuid)?.name ?? "—";

  return (
    <Card
      title="Schedules"
      action={
        !editing && (
          <div className="flex gap-1.5">
            <Button onClick={() => setEditing({ index: -1, draft: blank(s.profiles, "bedtime") })}>
              <Moon size={15} /> Bedtime
            </Button>
            <Button onClick={() => setEditing({ index: -1, draft: blank(s.profiles, "work") })}>
              <Plus size={15} /> Schedule
            </Button>
          </div>
        )
      }
    >
      <p className="max-w-xl text-sm text-slate-600 dark:text-slate-300">
        Block distracting apps and websites at set times, such as bedtime or school hours. Schedules sync to your other
        devices, and a focus session&apos;s own blocking comes first.
      </p>
      <ErrorNote error={error} />

      {s.schedules.length === 0 && !editing && <p className="mt-3 text-sm text-slate-500">No schedules yet.</p>}
      {s.schedules.length > 0 && (
        <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
          {s.schedules.map((x, i) => {
            const on = s.active?.id === x.id;
            return (
              <li key={x.id} className={cx("flex flex-wrap items-center gap-3 py-2.5 text-sm", !x.enabled && "opacity-50")}>
                <CalendarClock size={16} className={on ? "text-rose-500" : "text-indigo-500"} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{x.name}</span>
                    {on && (
                      <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[11px] text-rose-700 dark:bg-rose-950 dark:text-rose-300">
                        on until {s.active!.until.slice(11, 16)}
                      </span>
                    )}
                  </div>
                  <div className="tabular text-xs text-slate-500">
                    {x.start}–{x.end} · {daysText(x.days)} · blocks with {profileName(x.profile)}
                  </div>
                </div>
                <Toggle
                  label={`${x.name} on`}
                  checked={x.enabled}
                  onChange={(enabled) => save(s.schedules.map((y, j) => (j === i ? { ...y, enabled } : y)))}
                />
                <button
                  onClick={() => setEditing({ index: i, draft: { ...x, days: [...x.days] } })}
                  className="rounded p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                  aria-label={`Edit ${x.name}`}
                >
                  <Pencil size={14} />
                </button>
                <button
                  onClick={() => save(s.schedules.filter((_, j) => j !== i))}
                  className="rounded p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950"
                  aria-label={`Delete ${x.name}`}
                >
                  <Trash2 size={14} />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {editing && (
        <div className="mt-3 space-y-3 rounded-lg border border-indigo-200 p-3 text-sm dark:border-indigo-900">
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2">
              <span className="text-slate-500">Name</span>
              <input
                value={editing.draft.name}
                maxLength={40}
                onChange={(e) => setEditing({ ...editing, draft: { ...editing.draft, name: e.target.value } })}
                className={cx(field, "w-40")}
              />
            </label>
            <label className="flex items-center gap-2">
              <span className="text-slate-500">From</span>
              <input
                type="time"
                value={editing.draft.start}
                onChange={(e) => setEditing({ ...editing, draft: { ...editing.draft, start: e.target.value } })}
                className={field}
              />
            </label>
            <label className="flex items-center gap-2">
              <span className="text-slate-500">to</span>
              <input
                type="time"
                value={editing.draft.end}
                onChange={(e) => setEditing({ ...editing, draft: { ...editing.draft, end: e.target.value } })}
                className={field}
              />
            </label>
            {editing.draft.end <= editing.draft.start && editing.draft.end !== editing.draft.start && (
              <span className="text-xs text-slate-500">ends the next morning</span>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Days">
            {DAYS.map((name, i) => (
              <button
                key={name}
                type="button"
                aria-pressed={editing.draft.days[i]}
                onClick={() => {
                  const days = [...editing.draft.days];
                  days[i] = !days[i];
                  setEditing({ ...editing, draft: { ...editing.draft, days } });
                }}
                className={cx(
                  "min-w-11 rounded-full border px-2.5 py-1 text-xs",
                  editing.draft.days[i]
                    ? "border-indigo-600 bg-indigo-600 text-white"
                    : "border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800",
                )}
              >
                {name}
              </button>
            ))}
          </div>
          <label className="flex items-center gap-2">
            <span className="text-slate-500">Blocks with</span>
            <select
              value={editing.draft.profile ?? ""}
              onChange={(e) => setEditing({ ...editing, draft: { ...editing.draft, profile: e.target.value || null } })}
              className={field}
            >
              {s.profiles.map((p) => (
                <option key={p.uuid} value={p.uuid}>
                  {p.name}
                </option>
              ))}
            </select>
            <span className="text-xs text-slate-500">(profiles are set up above)</span>
          </label>
          <div className="flex gap-2">
            <Button
              variant="primary"
              onClick={() =>
                save(
                  editing.index < 0
                    ? [...s.schedules, editing.draft]
                    : s.schedules.map((y, j) => (j === editing.index ? editing.draft : y)),
                )
              }
            >
              {editing.index < 0 ? "Add schedule" : "Save"}
            </Button>
            <Button onClick={() => setEditing(null)}>Cancel</Button>
          </div>
        </div>
      )}

      {pending && (
        <div className="mt-3 rounded-lg border border-slate-200 p-3 text-sm dark:border-slate-700">
          <p className="mb-2 text-slate-600 dark:text-slate-300">
            {s.active?.name ?? "A schedule"} is blocking right now. Type <b>I want to stop</b> to change it anyway.
          </p>
          <input value={phrase} onChange={(e) => setPhrase(e.target.value)} className={cx(field, "mb-2 w-full")} aria-label="Confirmation phrase" autoFocus />
          <div className="flex gap-2">
            <Button variant="danger" disabled={phrase.trim().toLowerCase() !== "i want to stop"} onClick={() => save(pending, phrase)}>
              Confirm
            </Button>
            <Button
              onClick={() => {
                setPending(null);
                setEditing(null);
              }}
            >
              Keep it
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}

/** Dashboard: a schedule that's blocking now. */
export function ScheduleBanner() {
  const [s, setS] = useState<ScheduleStatus | null>(null);
  useEffect(() => {
    const load = () => api.schedules().then(setS).catch(logged("Schedules: load"));
    load();
    const t = setInterval(load, 30000);
    return () => clearInterval(t);
  }, []);
  if (!s?.active) return null;
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new CustomEvent("ft-navigate", { detail: "blocking" }))}
      aria-label="Open schedules"
      className="mb-3 flex w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-left text-sm text-indigo-950 hover:bg-indigo-100 dark:border-indigo-900 dark:bg-indigo-950/40 dark:text-indigo-100 dark:hover:bg-indigo-950/60"
    >
      <Moon size={16} />
      <span className="font-medium">{s.active.name} is on</span>
      <span className="opacity-80">{s.active.profileName} blocks distracting apps and sites</span>
      <span className="tabular ml-auto font-medium">until {s.active.until.slice(11, 16)}</span>
    </button>
  );
}
