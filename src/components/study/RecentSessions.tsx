import { openPage } from "../../lib/nav";
import { clock, dayLabel, fmtDuration } from "../../lib/format";
import type { FocusRecord } from "../../lib/types";
import { Card, cx } from "../ui";

export function RecentSessions({ history, appSecs }: { history: FocusRecord[]; appSecs: number }) {
  const list = history
    .filter((r) => r.mode === "study")
    .sort((a, b) => b.start.localeCompare(a.start))
    .slice(0, 4);
  const tag = (r: FocusRecord) => (r.completed ? "completed" : r.paused ? "paused" : "ended early");
  return (
    <Card
      title="Recent sessions"
      action={
        <button type="button" onClick={() => openPage("focus")} className="text-xs text-focus-ink hover:underline">
          All sessions
        </button>
      }
    >
      {list.length === 0 ? (
        <p className="text-sm text-muted">No study sessions yet.</p>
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
              <span className={cx("rounded-full px-2 py-0.5 text-[11px]", r.completed ? "bg-ok-soft text-ok-ink" : "bg-distraction-soft text-distraction-ink")}>{tag(r)}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-xs text-muted">Study apps and sites today: {fmtDuration(appSecs)}</p>
    </Card>
  );
}
