import { useEffect, useState } from "react";
import { Moon, Pencil, Plus, Trash2 } from "lucide-react";
import { api } from "../lib/api";
import { openPage } from "../lib/nav";
import { logged } from "../lib/logged";
import { useLoad } from "../lib/hooks";
import type { Schedule, ScheduleStatus } from "../lib/types";
import { Banner, Button, Card, ErrorNote, FIELD, Toggle, cx } from "./ui";

// 2024-01-01 was a Monday.
const DAYS = Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(undefined, { weekday: "short" }));
const EVERY = [true, true, true, true, true, true, true];
const WEEKDAYS = [true, true, true, true, true, false, false];

function daysText(days: boolean[]): string {
  if (days.every(Boolean)) return "every day";
  if (days.join() === WEEKDAYS.join()) return "weekdays";
  if (days.join() === [false, false, false, false, false, true, true].join()) return "weekends";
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
export function SchedulesCard({ onChange }: { onChange?: () => void }) {
  const { data: s, reload } = useLoad(() => api.schedules(), [], 30000);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ index: number; draft: Schedule } | null>(null);
  // A change that needs the stop phrase, waiting for it.
  const [pending, setPending] = useState<Schedule[] | null>(null);

  const save = async (list: Schedule[], withPhrase?: string) => {
    setError(null);
    try {
      await api.setSchedules(list, withPhrase);
      setEditing(null);
      setPending(null);
      reload();
      onChange?.();
    } catch (e) {
      const msg = String(e);
      if (msg.includes("I want to stop") && withPhrase === undefined) {
        setPending(list);
      } else {
        setError(msg);
      }
    }
  };

  if (!s) return null;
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
      <ErrorNote error={error} />

      {s.schedules.length === 0 && !editing && <p className="text-sm text-muted">No schedules yet, such as bedtime or school hours.</p>}
      {s.schedules.length > 0 && (
        <ul className="flex flex-col gap-3">
          {s.schedules.map((x, i) => (
            <ScheduleRow
              key={x.id}
              x={x}
              profileName={profileName(x.profile)}
              activeUntil={s.active?.id === x.id ? s.active.until : null}
              onToggle={(enabled) => save(s.schedules.map((y, j) => (j === i ? { ...y, enabled } : y)))}
              onEdit={() => setEditing({ index: i, draft: { ...x, days: [...x.days] } })}
              onDelete={() => save(s.schedules.filter((_, j) => j !== i))}
            />
          ))}
        </ul>
      )}

      {editing && (
        <ScheduleEditor
          draft={editing.draft}
          isNew={editing.index < 0}
          profiles={s.profiles}
          onChange={(draft) => setEditing({ ...editing, draft })}
          onSave={() => save(editing.index < 0 ? [...s.schedules, editing.draft] : s.schedules.map((y, j) => (j === editing.index ? editing.draft : y)))}
          onCancel={() => setEditing(null)}
        />
      )}

      {pending && (
        <PhraseConfirm
          blocking={s.active?.name ?? null}
          onConfirm={(phrase) => save(pending, phrase)}
          onKeep={() => {
            setPending(null);
            setEditing(null);
          }}
        />
      )}
      <p className="mt-4 text-xs text-muted">Changing a schedule while it blocks takes the stop phrase.</p>
    </Card>
  );
}

function ScheduleRow({
  x,
  profileName,
  activeUntil,
  onToggle,
  onEdit,
  onDelete,
}: {
  x: Schedule;
  profileName: string;
  /** When it stops blocking, if it's blocking now. */
  activeUntil: string | null;
  onToggle: (enabled: boolean) => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <li className={cx("flex items-center gap-2", !x.enabled && "opacity-50")}>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm">{x.name}</span>
          {activeUntil && (
            <span className="whitespace-nowrap rounded-full bg-distraction-soft px-2 py-0.5 text-[11px] text-distraction-ink">
              on until {activeUntil.slice(11, 16)}
            </span>
          )}
        </div>
        <div className="tabular mt-0.5 text-xs text-muted">
          {x.start}–{x.end} · {daysText(x.days)} · {profileName}
        </div>
      </div>
      <Toggle label={`${x.name} on`} checked={x.enabled} onChange={onToggle} />
      <button type="button" onClick={onEdit} className="rounded-lg p-1.5 text-muted hover:bg-sunken hover:text-ink" aria-label={`Edit ${x.name}`}>
        <Pencil size={14} />
      </button>
      <button
        type="button"
        onClick={onDelete}
        className="rounded-lg p-1.5 text-muted hover:bg-distraction-soft hover:text-distraction-ink"
        aria-label={`Delete ${x.name}`}
      >
        <Trash2 size={14} />
      </button>
    </li>
  );
}

function ScheduleEditor({
  draft,
  isNew,
  profiles,
  onChange,
  onSave,
  onCancel,
}: {
  draft: Schedule;
  isNew: boolean;
  profiles: ScheduleStatus["profiles"];
  onChange: (draft: Schedule) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  const set = (change: Partial<Schedule>) => onChange({ ...draft, ...change });
  return (
    <div className="mt-4 space-y-3 rounded-2xl border border-line-strong bg-sunken p-3 text-sm">
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2">
          <span className="text-muted">Name</span>
          <input
            value={draft.name}
            maxLength={40}
            onChange={(e) => set({ name: e.target.value })}
            className={cx(FIELD, "w-40 max-w-full")}
          />
        </label>
        <label className="flex items-center gap-2">
          <span className="text-muted">From</span>
          <input
            type="time"
            value={draft.start}
            onChange={(e) => set({ start: e.target.value })}
            className={FIELD}
          />
        </label>
        <label className="flex items-center gap-2">
          <span className="text-muted">to</span>
          <input
            type="time"
            value={draft.end}
            onChange={(e) => set({ end: e.target.value })}
            className={FIELD}
          />
        </label>
        {draft.end <= draft.start && draft.end !== draft.start && (
          <span className="text-xs text-muted">ends the next morning</span>
        )}
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Days">
        {DAYS.map((name, i) => (
          <button
            key={name}
            type="button"
            aria-pressed={draft.days[i]}
            onClick={() => {
              const days = [...draft.days];
              days[i] = !days[i];
              set({ days });
            }}
            className={cx(
              "min-w-11 rounded-full border px-2.5 py-1 text-xs",
              draft.days[i]
                ? "border-focus bg-focus text-on-focus"
                : "border-line-strong text-muted hover:bg-surface hover:text-ink",
            )}
          >
            {name}
          </button>
        ))}
      </div>
      <label className="flex flex-wrap items-center gap-2">
        <span className="text-muted">Blocks with</span>
        <select
          value={draft.profile ?? ""}
          onChange={(e) => set({ profile: e.target.value || null })}
          className={FIELD}
        >
          {profiles.map((p) => (
            <option key={p.uuid} value={p.uuid}>
              {p.name}
            </option>
          ))}
        </select>
        <span className="text-xs text-muted">(profiles are set up on this page)</span>
      </label>
      <div className="flex gap-2">
        <Button
          variant="primary"
          onClick={onSave}
        >
          {isNew ? "Add schedule" : "Save"}
        </Button>
        <Button onClick={onCancel}>Cancel</Button>
      </div>
    </div>
  );
}

/** Changing schedules while one blocks takes the stop phrase. */
function PhraseConfirm({ blocking, onConfirm, onKeep }: { blocking: string | null; onConfirm: (phrase: string) => void; onKeep: () => void }) {
  const [phrase, setPhrase] = useState("");
  return (
    <div className="mt-4 rounded-2xl border border-line-strong bg-sunken p-3 text-sm">
      <p className="mb-2 text-muted">
        {blocking ?? "A schedule"} is blocking right now. Type <b>I want to stop</b> to change it anyway.
      </p>
      <input value={phrase} onChange={(e) => setPhrase(e.target.value)} className={cx(FIELD, "mb-2 w-full")} aria-label="Confirmation phrase" autoFocus />
      <div className="flex gap-2">
        <Button variant="danger" disabled={phrase.trim().toLowerCase() !== "i want to stop"} onClick={() => onConfirm(phrase)}>
          Confirm
        </Button>
        <Button
          onClick={onKeep}
        >
          Keep it
        </Button>
      </div>
    </div>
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
    <Banner icon={Moon} onClick={() => openPage("blocking")} label="Open schedules">
      <span className="min-w-0 flex-1">
        <b className="font-semibold">{s.active.name} is on</b> · {s.active.profileName} blocks distracting apps and sites
      </span>
      <span className="tabular font-medium">until {s.active.until.slice(11, 16)}</span>
    </Banner>
  );
}
