import { clock, fmtDuration, today } from "../../lib/format";
import { resultOf, whenLabel, type Result } from "../../lib/sessions";
import type { FocusEvent, FocusRecord } from "../../lib/types";
import { Empty, cx } from "../ui";

const TIME_TONE: Record<Result, string> = {
  completed: "text-ok-ink",
  "ended early": "text-distraction-ink",
  interrupted: "text-distraction-ink",
  paused: "text-muted",
};

/** The phone's session history: one row each, done against planned time and how it ended (#139). */
export function HistoryList({ items, events }: { items: FocusRecord[]; events: FocusEvent[] }) {
  if (!items.length) return <Empty>Finished sessions show up here.</Empty>;
  const day = today();
  return (
    <ul>
      {items.map((r) => {
        const result = resultOf(r, events);
        const details = [r.mode === "study" && "Study", r.subject !== r.label && r.subject, r.goalText && `Goal: ${r.goalText}`].filter(Boolean).join(" · ");
        return (
          <li key={r.id} className="flex min-h-[52px] items-center gap-3 py-1.5">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm">{r.label}</p>
              <p className="text-xs text-muted">
                {whenLabel(r.day, day)} {clock(r.start)} · {result}
              </p>
              {details && <p className="line-clamp-2 break-words text-xs text-muted">{details}</p>}
            </div>
            <span className={cx("tabular shrink-0 whitespace-nowrap text-[13px]", TIME_TONE[result])}>
              {fmtDuration(r.actualSecs)} / {fmtDuration(r.plannedSecs)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
