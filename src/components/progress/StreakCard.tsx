import { openPage, usePhoneLayout } from "../../lib/nav";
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
  const phone = usePhoneLayout();
  return (
    <section aria-label={meta.title} className={cx("flex min-w-0 flex-col rounded-3xl border border-line bg-surface", phone ? "gap-3 p-4" : "gap-3.5 p-[22px]")}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-display text-base font-semibold">{meta.title}</h2>
        {s.available && <span className="text-xs text-muted">best {s.best} {s.best === 1 ? "day" : "days"}</span>}
      </div>
      {s.available ? (
        <>
          <div className="flex items-end gap-2.5">
            <p className={cx("tabular font-display font-semibold leading-none", phone ? "text-[40px]" : "text-[44px]")}>{s.days}</p>
            <span className={cx("pb-1 text-muted", phone && "min-w-0 text-[13px]")}>{s.days === 0 ? meta.empty : meta.unit}</span>
          </div>
          <div role="img" aria-label={dotLabel(s.recent, s.kind)} className={cx("grid", phone ? "grid-cols-7 gap-1.5" : "grid-cols-[repeat(21,minmax(0,1fr))] gap-[5px]")}>
            {s.recent.map((on, i) => (
              <span
                key={i}
                data-dot={on ? "on" : "off"}
                className={cx(
                  phone ? "h-6 rounded-lg" : "aspect-square rounded-full",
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
          <button type="button" onClick={() => openPage("blocking")} className={cx("rounded font-medium text-focus-ink hover:underline", phone && "block min-h-11", FOCUS_RING)}>
            Open Guardrails
          </button>
        </p>
      )}
    </section>
  );
}
