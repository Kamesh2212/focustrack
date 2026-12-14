import { useState, type ReactNode } from "react";
import { ChevronDown, ChevronRight, Pencil, Trash2 } from "lucide-react";
import { usePhoneLayout } from "../../lib/nav";
import type { StudyData, StudySubject } from "../../lib/types";
import { Button, ConfirmButton, FIELD, cx } from "../ui";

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
  const phone = usePhoneLayout();
  return (
    <select value={value ?? ""} onChange={(e) => onChange(e.target.value || null)} className={cx(FIELD, "min-w-[120px] flex-1", phone && "min-h-11 w-full")} aria-label="Subject">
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
  const phone = usePhoneLayout();
  if (total <= RECENT) return null;
  return (
    <button type="button" onClick={onToggle} className={cx("self-start text-xs text-focus-ink hover:underline", phone && "min-h-11")}>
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

/** Save and Cancel under a form; on phones, also Delete, since rows have no buttons of their own. */
export function FormActions({ onSave, onCancel, onDelete }: { onSave: () => void; onCancel: () => void; onDelete?: () => void }) {
  const phone = usePhoneLayout();
  const size = phone ? "touch" : "md";
  return (
    <div className={cx("flex gap-2", phone && "flex-wrap")}>
      <Button variant="primary" size={size} onClick={onSave}>
        Save
      </Button>
      <Button size={size} onClick={onCancel}>
        Cancel
      </Button>
      {phone && onDelete && <ConfirmButton size="touch" tone="danger" label="Delete" confirmLabel="Really delete" onConfirm={onDelete} />}
    </div>
  );
}

/** A tappable phone row: what it is, a line under it, and where it leads. */
export function PhoneRow({ title, sub, lead, open, onClick }: { title: ReactNode; sub?: ReactNode; lead?: ReactNode; open?: boolean; onClick: () => void }) {
  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <button type="button" onClick={onClick} aria-expanded={open} className="flex min-h-[52px] w-full min-w-0 items-center gap-3 text-left">
      {lead}
      <span className="min-w-0 flex-1 break-words">
        <span className="block text-sm">{title}</span>
        {sub && <span className="block text-xs text-muted">{sub}</span>}
      </span>
      <Chevron size={18} className="shrink-0 text-muted" aria-hidden />
    </button>
  );
}

/** A phone row that shows its section under it when tapped. */
export function Disclosure({ title, sub, children }: { title: string; sub: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <PhoneRow title={title} sub={sub} open={open} onClick={() => setOpen(!open)} />
      {open && <div className="pb-2 pt-1">{children}</div>}
    </div>
  );
}

/** The full-width button under a phone list. */
export function AddButton({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <div className="mt-3 flex flex-col">
      <Button size="touch" onClick={onClick}>
        {children}
      </Button>
    </div>
  );
}
