import { openPage, usePhoneLayout } from "../../lib/nav";
import { recentStudy, sessionTag } from "../../lib/study";
import { whenLabel } from "../../lib/sessions";
import { clock, dayLabel, fmtDuration, today } from "../../lib/format";
import type { FocusRecord } from "../../lib/types";
import { Card, cx } from "../ui";

export function RecentSessions({ history, appSecs }: { history: FocusRecord[]; appSecs: number }) {
  const phone = usePhoneLayout();
  const list = recentStudy(history);
  return (
    <Card
      compact={phone}
      title="Recent sessions"
      action={
        <button type="button" onClick={() => openPage("focus")} className={cx("text-xs text-focus-ink hover:underline", phone && "min-h-11 px-2")}>
          All sessions
        </button>
      }
    >
      {list.length === 0 ? (
        <p className="text-sm text-muted">No study sessions yet.</p>
      ) : phone ? (
        <ul>
          {list.map((r) => (
            <li key={r.id} className="flex min-h-[52px] items-center gap-3">
              <span className="min-w-0 flex-1 break-words">
                <span className="block text-sm">
                  {r.label} · {fmtDuration(r.actualSecs)}
                </span>
                <span className="block text-xs text-muted">
                  {r.subject && r.subject !== r.label ? `${r.subject} · ` : ""}
                  {whenLabel(r.day, today())} {clock(r.start)} · {sessionTag(r)}
                </span>
              </span>
              {!r.completed && <span className="shrink-0 text-[13px] text-distraction-ink">{r.paused ? "Paused" : "Early"}</span>}
            </li>
          ))}
        </ul>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {list.map((r) => (
            <li key={r.id} className="flex items-center gap-3 text-[13px]">
              <span className="min-w-0 flex-1">
                <span className="block truncate">{r.label}</span>
                <span className="block truncate text-xs text-muted">
                  {r.subject ? `${r.subject} · ` : ""}
                  {dayLabel(r.day)} {clock(r.start)}
                </span>
              </span>
              <span className="tabular">{fmtDuration(r.actualSecs)}</span>
              <span className={cx("rounded-full px-2 py-0.5 text-[11px]", r.completed ? "bg-ok-soft text-ok-ink" : "bg-distraction-soft text-distraction-ink")}>{sessionTag(r)}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-xs text-muted">Study apps and sites today: {fmtDuration(appSecs)}</p>
    </Card>
  );
}
