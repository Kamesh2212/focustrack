import { clock, dayLabel, fmtDuration } from "../../lib/format";
import { resultOf, type Result } from "../../lib/sessions";
import type { FocusEvent, FocusRecord } from "../../lib/types";
import { Empty, cx } from "../ui";

const TAG: Record<Result, string> = {
  completed: "bg-ok-soft text-ok-ink",
  "ended early": "bg-distraction-soft text-distraction-ink",
  interrupted: "bg-distraction-soft text-distraction-ink",
  paused: "bg-sunken text-muted",
};

/** Sessions with planned against done time and how each ended (#114). */
export function SessionTable({ items, events }: { items: FocusRecord[]; events: FocusEvent[] }) {
  if (!items.length) return <Empty>Finished sessions show up here.</Empty>;
  return (
    <table className="w-full text-left">
      <thead>
        <tr className="text-[11px] uppercase tracking-wider text-muted">
          <th scope="col" className="px-3.5 py-3 font-normal">
            <span className="sr-only">Kind</span>
          </th>
          <th scope="col" className="w-full py-3 font-normal">Session</th>
          <th scope="col" className="hidden whitespace-nowrap px-3.5 py-3 font-normal sm:table-cell">Planned · done</th>
          <th scope="col" className="px-3.5 py-3 text-right font-normal">Result</th>
        </tr>
      </thead>
      <tbody>
        {items.map((r) => {
          const result = resultOf(r, events);
          const time = `${fmtDuration(r.plannedSecs)} · ${fmtDuration(r.actualSecs)}`;
          return (
            <tr key={r.id} className="border-t border-line">
              <td className="px-3.5 py-3">
                <span className={cx("block w-[52px] rounded-full py-[3px] text-center text-[11px]", r.mode === "study" ? "bg-focus-soft text-focus-ink" : "bg-sunken text-muted")}>
                  {r.mode === "study" ? "Study" : "Focus"}
                </span>
              </td>
              <td className="min-w-0 py-3">
                <span className="block text-sm">{r.label}</span>
                <span className="block text-xs text-muted">
                  {[r.subject !== r.label && r.subject, r.goalText && `Goal: ${r.goalText}`, `${dayLabel(r.day)} ${clock(r.start)}`].filter(Boolean).join(" · ")}
                  <span className="sm:hidden"> · {time}</span>
                </span>
              </td>
              <td className="tabular hidden whitespace-nowrap px-3.5 py-3 text-[13px] sm:table-cell">{time}</td>
              <td className="px-3.5 py-3 text-right">
                <span className={cx("whitespace-nowrap rounded-full px-2 py-[3px] text-[11px]", TAG[result])}>{result}</span>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
