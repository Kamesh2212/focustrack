import { useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import type { StudyData, StudySubject } from "../../lib/types";
import { Button, FIELD, cx } from "../ui";

/** Rows shown before "Show all". */
export const RECENT = 3;
/** An add or edit form inside a card. */
export const FORM = "mb-4 flex flex-col gap-3 rounded-2xl border border-line-strong p-3 text-sm";

export type Props = { d: StudyData; reload: () => void };

export function SubjectTag({ s }: { s: StudySubject | undefined }) {
  if (!s) return <span>No subject</span>;
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: s.color }} aria-hidden />
      {s.name}
    </span>
  );
}

export function SubjectSelect({ d, value, onChange }: { d: StudyData; value: string | null; onChange: (id: string | null) => void }) {
  return (
    <select value={value ?? ""} onChange={(e) => onChange(e.target.value || null)} className={cx(FIELD, "min-w-[120px] flex-1")} aria-label="Subject">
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

export function RowButtons({ name, onEdit, onDelete }: { name: string; onEdit: () => void; onDelete: () => void }) {
  const [sure, setSure] = useState(false);
  if (sure) {
    return (
      <span className="flex shrink-0 gap-1.5">
        <Button variant="danger" onClick={onDelete}>
          Delete
        </Button>
        <Button onClick={() => setSure(false)}>Keep</Button>
      </span>
    );
  }
  const icon = "rounded-lg p-1.5 text-muted hover:bg-sunken hover:text-ink";
  return (
    <span className="flex shrink-0">
      <button type="button" onClick={onEdit} className={icon} aria-label={`Edit ${name}`}>
        <Pencil size={14} />
      </button>
      <button type="button" onClick={() => setSure(true)} className={cx(icon, "hover:text-distraction-ink")} aria-label={`Delete ${name}`}>
        <Trash2 size={14} />
      </button>
    </span>
  );
}

export function ShowMore({ open, total, onToggle, what }: { open: boolean; total: number; onToggle: () => void; what: string }) {
  if (total <= RECENT) return null;
  return (
    <button type="button" onClick={onToggle} className="self-start text-xs text-focus-ink hover:underline">
      {open ? "Show fewer" : `Show all ${total} ${what}`}
    </button>
  );
}

/** Saves, shows what went wrong, and reloads. */
export function useSave(reload: () => void) {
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
