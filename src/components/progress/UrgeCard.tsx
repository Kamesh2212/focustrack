import { api } from "../../lib/api";
import { useLoad } from "../../lib/hooks";
import { openPage, usePhoneLayout } from "../../lib/nav";
import type { UrgeSummary } from "../../lib/types";
import { ErrorNote, cx } from "../ui";
import { FOCUS_RING } from "../insights/shared";

const PARTS = [
  { key: "blocked", label: "Blocked", color: "bg-focus/60" },
  { key: "resisted", label: "Let go", color: "bg-ok" },
  { key: "opened", label: "Opened anyway", color: "bg-distraction" },
] as const;

/** Phones: the counts and the top urge as tiles, in place of the bar and legend. */
function UrgeTiles({ u }: { u: UrgeSummary }) {
  const tiles: { label: string; value: string; name?: boolean }[] = PARTS.map((p) => ({ label: p.label, value: String(u[p.key]) }));
  if (u.top.length > 0) tiles.push({ label: "Top urge", value: u.top[0].name, name: true });
  return (
    <ul className="grid grid-cols-2 gap-2">
      {tiles.map((t) => (
        <li key={t.label} className="min-w-0 rounded-2xl bg-sunken p-3">
          <p className="text-xs text-muted">{t.label}</p>
          <p className={cx("tabular truncate font-display font-semibold", t.name ? "text-lg leading-8" : "text-[22px]")}>{t.value}</p>
        </li>
      ))}
    </ul>
  );
}

/** The urges in a summary: how they ended, and what was reached for most. */
export function UrgeView({ u }: { u: UrgeSummary }) {
  const phone = usePhoneLayout();
  const total = u.blocked + u.resisted + u.opened;
  if (total === 0) return <p className="text-sm text-muted">No urges this week.</p>;
  return (
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
      <div className="flex flex-col gap-3 lg:col-span-7">
        {phone ? (
          <UrgeTiles u={u} />
        ) : (
          <>
            <div
              role="img"
              aria-label={`${total} ${total === 1 ? "urge" : "urges"}: ${u.blocked} blocked, ${u.resisted} let go, ${u.opened} opened anyway`}
              className="flex h-3 gap-0.5 overflow-hidden rounded-md"
            >
              {PARTS.map((p) => u[p.key] > 0 && <span key={p.key} className={p.color} style={{ flex: u[p.key] }} />)}
            </div>
            <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-[13px]">
              {PARTS.map((p) => (
                <li key={p.key} className="flex items-center gap-2">
                  <span aria-hidden className={cx("h-2 w-2 rounded-sm", p.color)} />
                  {p.label} <span className="tabular">{u[p.key]}</span>
                </li>
              ))}
            </ul>
          </>
        )}
        <p className="text-xs leading-normal text-muted">
          Each time you reach for something that&apos;s blocked or behind the pause. Counted on this device.
        </p>
      </div>
      {u.top.length > 0 && (
        <div className="flex min-w-0 flex-col gap-2 lg:col-span-5">
          <span className="text-xs text-muted">What you reached for most</span>
          <ul className="flex flex-col gap-2">
            {u.top.slice(0, 3).map((t) => (
              <li key={`${t.kind}:${t.name}`} className="flex items-center gap-3 rounded-xl bg-sunken px-3 py-2 text-[13px]">
                <span className="min-w-0 flex-1 truncate">{t.name}</span>
                <span className="text-xs text-muted">{t.kind}</span>
                <span className="tabular w-7 text-right">{t.count}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** Urges this week (Progress only; Insights has its own card). */
export function UrgeCard({ from, to }: { from: string; to: string }) {
  const { data, error } = useLoad(() => api.urges(from, to), [from, to]);
  const phone = usePhoneLayout();
  return (
    <section aria-label="Urges" className={cx("flex min-w-0 flex-col rounded-3xl border border-line bg-surface", phone ? "gap-3 p-4" : "gap-3.5 p-[22px]")}>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h2 className="font-display text-base font-semibold">
          Urges <span className="font-sans text-[13px] font-normal text-muted">· this week</span>
        </h2>
        <button type="button" onClick={() => openPage("blocking")} className={cx("rounded text-xs text-focus-ink hover:underline", phone && "min-h-11", FOCUS_RING)}>
          Pause before distractions
        </button>
      </div>
      <ErrorNote error={error} />
      {data && <UrgeView u={data} />}
    </section>
  );
}
