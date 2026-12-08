import { openPage } from "../../lib/nav";
import { dotLabel } from "../../lib/progress";
import type { Streak } from "../../lib/types";
import { cx } from "../ui";
import { FOCUS_RING } from "../insights/shared";

const STREAKS: Record<Streak["kind"], { title: string; unit: string; empty: string; dot: string; ring: string }> = {
  focus: {
    title: "Focus streak",
    unit: "days with a finished session",
    empty: "Finish a focus session today to start one.",
    dot: "bg-focus",
    ring: "ring-focus",
  },
  limits: {
    title: "Within your limits",
    unit: "days without going over a daily limit",
    empty: "Stay within your daily limits today to start one.",
    dot: "bg-ok",
    ring: "ring-ok",
  },
};

/** One streak: the run so far, the best, and the last 21 days as dots (today ringed, on the right). */
export function StreakCard({ s }: { s: Streak }) {
  const meta = STREAKS[s.kind];
  return (
    <section aria-label={meta.title} className="flex min-w-0 flex-col gap-3.5 rounded-3xl border border-line bg-surface p-[22px]">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-display text-base font-semibold">{meta.title}</h2>
        {s.available && <span className="text-xs text-muted">best {s.best} {s.best === 1 ? "day" : "days"}</span>}
      </div>
      {s.available ? (
        <>
          <div className="flex items-end gap-2.5">
            <p className="tabular font-display text-[44px] font-semibold leading-none">{s.days}</p>
            <span className="pb-1 text-muted">{s.days === 0 ? meta.empty : meta.unit}</span>
          </div>
          <div role="img" aria-label={dotLabel(s.recent, s.kind)} className="grid grid-cols-[repeat(21,minmax(0,1fr))] gap-[5px]">
            {s.recent.map((on, i) => (
              <span
                key={i}
                data-dot={on ? "on" : "off"}
                className={cx(
                  "aspect-square rounded-full",
                  on ? meta.dot : "bg-line",
                  i === s.recent.length - 1 && cx("ring-1 ring-offset-2 ring-offset-surface", on ? meta.ring : "ring-muted"),
                )}
              />
            ))}
          </div>
        </>
      ) : (
        <p className="text-sm text-muted">
          Set a daily limit to start this streak.{" "}
          <button type="button" onClick={() => openPage("blocking")} className={cx("rounded font-medium text-focus-ink hover:underline", FOCUS_RING)}>
            Open Guardrails
          </button>
        </p>
      )}
    </section>
  );
}
