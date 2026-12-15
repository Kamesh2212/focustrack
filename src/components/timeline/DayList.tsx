import type { SessionRow } from "../../lib/types";
import { clock, fmtDuration } from "../../lib/format";
import { usePhoneLayout } from "../../lib/nav";
import { Card } from "../ui";
import { dayParts, dayTotal } from "./day";

/** A session on a phone: the name may wrap, with the times and category under it. */
function PhoneRow({ r }: { r: SessionRow }) {
  return (
    <li className="flex min-h-[52px] min-w-0 items-center gap-3 py-1.5">
      <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: r.color }} />
      <div className="min-w-0 flex-1">
        <p className="break-words text-sm">{r.appName}</p>
        <p className="tabular truncate text-xs text-muted">
          {clock(r.start)}–{clock(r.end)} · {r.category}
        </p>
      </div>
      <span className="tabular shrink-0 text-[13px] text-muted">{fmtDuration(r.secs)}</span>
    </li>
  );
}

/** The selected day's sessions, newest first; two columns when the card is wide. */
export function DayList({ day, rows }: { day: string; rows: SessionRow[] }) {
  const p = dayParts(day);
  const phone = usePhoneLayout();
  return (
    <Card compact={phone} className="@container">
      <header className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 className="font-display text-base font-semibold">
          {p.weekday}, {p.date} {p.month}
        </h2>
        <span className="tabular text-xs text-muted">
          {fmtDuration(dayTotal(rows))} · {rows.length} {rows.length === 1 ? "session" : "sessions"}
        </span>
      </header>
      <ul className="grid grid-cols-1 gap-x-10 @3xl:grid-cols-2">
        {rows.map((r) => phone ? <PhoneRow key={r.id} r={r} /> : (
          <li key={r.id} className="flex h-11 min-w-0 items-center gap-3 border-b border-line text-[13px]">
            <span className="tabular w-24 shrink-0 text-xs text-muted">
              {clock(r.start)}–{clock(r.end)}
            </span>
            <span aria-hidden className="h-2 w-2 shrink-0 rounded-[2px]" style={{ background: r.color }} />
            <span className="min-w-0 truncate font-medium">{r.appName}</span>
            <span className="hidden min-w-0 truncate text-xs text-muted @md:inline">{r.category}</span>
            <span className="tabular ml-auto shrink-0">{fmtDuration(r.secs)}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
