import { useEffect, useState } from "react";
import { Moon, Pencil, Plus, Trash2 } from "lucide-react";
import { api } from "../lib/api";
import { openGuardrailRules, usePhoneLayout } from "../lib/nav";
import { logged } from "../lib/logged";
import { useLoad } from "../lib/hooks";
import type { Schedule, ScheduleStatus } from "../lib/types";
import { Banner, Button, Card, ErrorNote, Toggle, cx } from "./ui";
import { PhraseConfirm } from "./PhraseConfirm";
import { DAYS, ScheduleEditor } from "./schedules/ScheduleEditor";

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
  const phone = usePhoneLayout();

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

  const add = (
    <div className={cx("flex gap-1.5", phone && "flex-wrap")}>
      <Button size={phone ? "touch" : undefined} onClick={() => setEditing({ index: -1, draft: blank(s.profiles, "bedtime") })}>
        <Moon size={15} /> Bedtime
      </Button>
      <Button size={phone ? "touch" : undefined} onClick={() => setEditing({ index: -1, draft: blank(s.profiles, "work") })}>
        <Plus size={15} /> Schedule
      </Button>
    </div>
  );

  return (
    <Card compact={phone} title="Schedules" action={!phone && !editing && add}>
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
          onConfirm={(phrase) => save(pending, phrase)}
          onKeep={() => {
          }}
        >
          {s.active?.name ?? "A schedule"} is blocking right now. Type <b>I want to stop</b> to change it anyway.
        </PhraseConfirm>
      )}
      {phone && !editing && <div className="mt-3">{add}</div>}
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
  const phone = usePhoneLayout();
  const icon = cx("rounded-lg text-muted", phone ? "flex h-11 w-11 shrink-0 items-center justify-center" : "p-1.5");
  return (
    <li className={cx("flex items-center gap-2", !x.enabled && "opacity-50")}>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className={cx("text-sm", phone && "min-w-0 break-words")}>{x.name}</span>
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
      <Toggle touch={phone} label={`${x.name} on`} checked={x.enabled} onChange={onToggle} />
      <button type="button" onClick={onEdit} className={cx(icon, "hover:bg-sunken hover:text-ink")} aria-label={`Edit ${x.name}`}>
        <Pencil size={14} />
      </button>
      <button
        type="button"
        onClick={onDelete}
        className={cx(icon, "hover:bg-distraction-soft hover:text-distraction-ink")}
        aria-label={`Delete ${x.name}`}
      >
        <Trash2 size={14} />
      </button>
    </li>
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
    <Banner icon={Moon} onClick={openGuardrailRules} label="Open schedules">
      <span className="min-w-0 flex-1">
        <b className="font-semibold">{s.active.name} is on</b> · {s.active.profileName} blocks distracting apps and sites
      </span>
      <span className="tabular font-medium">until {s.active.until.slice(11, 16)}</span>
    </Banner>
  );
}
