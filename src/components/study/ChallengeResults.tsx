import { useState } from "react";
import { api } from "../../lib/api";
import { dayLabel, fmtDuration } from "../../lib/format";
import { useLoad } from "../../lib/hooks";
import { DIFFICULTY, OUTCOME, took } from "../Challenges";
import { Card, ErrorNote, cx } from "../ui";
import { RECENT, ShowMore } from "./shared";

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Phones: synced challenge results, read-only. Challenges are started on computers (#107). */
export function ChallengeResults() {
  const { data, error } = useLoad(() => api.challenges(), [], 30000);
  // Signed out there are no device names, which is fine.
  const devices = useLoad(() => api.syncDevices(), []).data;
  const [all, setAll] = useState(false);
  const list = data?.history ?? [];
  return (
    <Card title="LeetCode challenges" compact>
      <ErrorNote error={error} />
      {data && list.length === 0 && <p className="text-sm text-muted">Your finished challenges show up here.</p>}
      <ul>
        {(all ? list : list.slice(0, RECENT)).map((c) => {
          const device = devices?.find((x) => x.id === c.device && !x.current)?.name;
          const judged = c.outcome === "accepted" || c.outcome === "not_accepted";
          return (
            <li key={c.id} className="flex min-h-[52px] items-center gap-3">
              <span className="min-w-0 flex-1 break-words">
                <span className="block text-sm">{c.title}</span>
                <span className="block text-xs text-muted">
                  {OUTCOME[c.outcome] ?? "Running"}
                  {judged && (c.verified ? " · verified" : " · unverified")} · <span className={DIFFICULTY[c.difficulty]}>{cap(c.difficulty)}</span> · {dayLabel(c.start.slice(0, 10))}
                  {device && ` · on ${device}`}
                </span>
              </span>
              {c.end && <span className={cx("shrink-0 text-[13px]", c.outcome === "accepted" ? "text-ok-ink" : "text-muted")}>{fmtDuration(took(c))}</span>}
            </li>
          );
        })}
      </ul>
      <ShowMore open={all} total={list.length} onToggle={() => setAll(!all)} what="results" />
      <p className="mt-2 text-xs text-muted">Challenges run on your computer, where the browser extension can check the result.</p>
    </Card>
  );
}
