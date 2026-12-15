import { ChevronRight } from "lucide-react";
import { api } from "../../lib/api";
import { useLoad } from "../../lib/hooks";
import { focusFirstSummary, pauseSummary, schedulesSummary } from "../../lib/guardrails";
import type { FocusFirstStatus, ScheduleStatus } from "../../lib/types";
import { Card } from "../ui";

/** Phones: the rules in a line each; any of them opens the Rules screen. */
export function RulesSummary({ focusFirst, schedules, onOpen }: { focusFirst: FocusFirstStatus | null; schedules: ScheduleStatus | null; onOpen: () => void }) {
  const pause = useLoad(() => api.pauseConfig(), []);
  const rows = [
    ["Focus first", focusFirstSummary(focusFirst)],
    ["Schedules", schedulesSummary(schedules)],
    ["Pause before distractions", pauseSummary(pause.data)],
    ["Solve to unlock", "Set on your computer"],
  ];
  return (
    <Card compact title="Rules">
      <div className="flex flex-col">
        {rows.map(([title, text]) => (
          <button key={title} type="button" onClick={onOpen} className="flex min-h-[52px] items-center gap-3 py-2 text-left">
            <span className="min-w-0 flex-1">
              <span className="block text-sm">{title}</span>
              <span className="block break-words text-xs text-muted">{text}</span>
            </span>
            <ChevronRight size={18} aria-hidden className="shrink-0 text-muted" />
          </button>
        ))}
      </div>
    </Card>
  );
}
