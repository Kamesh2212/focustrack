import { useState } from "react";
import { usePhoneLayout } from "../../lib/nav";
import type { Schedule, ScheduleStatus } from "../../lib/types";
import { Button, FIELD, cx } from "../ui";

// 2024-01-01 was a Monday.
export const DAYS = Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(undefined, { weekday: "short" }));

export function ScheduleEditor({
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
  const phone = usePhoneLayout();
  const field = cx(FIELD, phone && "min-h-11");
  const size = phone ? "touch" : undefined;
  return (
    <div className="mt-4 space-y-3 rounded-2xl border border-line-strong bg-sunken p-3 text-sm">
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2">
          <span className="text-muted">Name</span>
          <input
            value={draft.name}
            maxLength={40}
            onChange={(e) => set({ name: e.target.value })}
            className={cx(field, "w-40 max-w-full")}
          />
        </label>
        <label className="flex items-center gap-2">
          <span className="text-muted">From</span>
          <input
            type="time"
            value={draft.start}
            onChange={(e) => set({ start: e.target.value })}
            className={field}
          />
        </label>
        <label className="flex items-center gap-2">
          <span className="text-muted">to</span>
          <input
            type="time"
            value={draft.end}
            onChange={(e) => set({ end: e.target.value })}
            className={field}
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
              phone && "h-11",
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
          className={field}
        >
          {profiles.map((p) => (
            <option key={p.uuid} value={p.uuid}>
              {p.name}
            </option>
          ))}
        </select>
        <span className="text-xs text-muted">({phone ? "set up on Guardrails" : "profiles are set up on this page"})</span>
      </label>
      <div className="flex gap-2">
        <Button
          size={size}
          variant="primary"
          onClick={onSave}
        >
          {isNew ? "Add schedule" : "Save"}
        </Button>
        <Button size={size} onClick={onCancel}>Cancel</Button>
      </div>
    </div>
  );
}

/** Changing schedules while one blocks takes the stop phrase. */
export function PhraseConfirm({ blocking, onConfirm, onKeep }: { blocking: string | null; onConfirm: (phrase: string) => void; onKeep: () => void }) {
  const [phrase, setPhrase] = useState("");
  const phone = usePhoneLayout();
  const size = phone ? "touch" : undefined;
  return (
    <div className="mt-4 rounded-2xl border border-line-strong bg-sunken p-3 text-sm">
      <p className="mb-2 text-muted">
        {blocking ?? "A schedule"} is blocking right now. Type <b>I want to stop</b> to change it anyway.
      </p>
      <input value={phrase} onChange={(e) => setPhrase(e.target.value)} className={cx(FIELD, "mb-2 w-full", phone && "min-h-11")} aria-label="Confirmation phrase" autoFocus />
      <div className="flex gap-2">
        <Button size={size} variant="danger" disabled={phrase.trim().toLowerCase() !== "i want to stop"} onClick={() => onConfirm(phrase)}>
          Confirm
        </Button>
        <Button
          size={size}
          onClick={onKeep}
        >
          Keep it
        </Button>
      </div>
    </div>
  );
}
