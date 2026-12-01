import { useState } from "react";
import { AppWindow, Globe, Wind } from "lucide-react";
import { api } from "../lib/api";
import { useLoad } from "../lib/hooks";
import type { PauseConfig, UrgeSummary } from "../lib/types";
import { Card, ErrorNote, Toggle, cx } from "./ui";

/**
 * #32: a breathing pause before apps and websites in distracting categories.
 * The setting syncs to your other devices.
 */
export function PauseCard() {
  const { data: c, reload } = useLoad(() => api.pauseConfig(), []);
  const [error, setError] = useState<string | null>(null);
  if (!c) return null;
  const save = async (change: Partial<PauseConfig>) => {
    setError(null);
    try {
      await api.setPause({ ...c, ...change });
      reload();
    } catch (e) {
      setError(String(e));
    }
  };
  const field = "rounded-md border border-slate-200 bg-white px-2 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900";
  return (
    <Card title="Pause before distractions">
      <div className="flex flex-wrap items-start justify-between gap-3 text-sm">
        <p className="max-w-xl text-slate-600 dark:text-slate-300">
          Opening an app or website in a distracting category (Entertainment, Social Media, Gaming, or any category you mark
          distracting) first shows a short breathing pause: do you really want to? Often the urge passes.
        </p>
        <Toggle label="Pause before distractions" checked={c.enabled} onChange={(enabled) => save({ enabled })} />
      </div>
      <ErrorNote error={error} />
      {c.enabled && (
        <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-sm">
          <label className="flex items-center gap-2">
            <span className="text-slate-500">Pause for</span>
            <select value={c.secs} onChange={(e) => save({ secs: Number(e.target.value) })} className={field}>
              {[5, 10, 15, 20, 30].map((s) => (
                <option key={s} value={s}>
                  {s} seconds
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2">
            <span className="text-slate-500">After opening anyway, no pause for</span>
            <select value={c.allowMins} onChange={(e) => save({ allowMins: Number(e.target.value) })} className={field}>
              {[5, 10, 15, 30, 60].map((m) => (
                <option key={m} value={m}>
                  {m} minutes
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
    </Card>
  );
}

/** Reports: how often you reached for something blocked or paused, and what happened. */
export function UrgesCard({ from, to }: { from: string; to: string }) {
  const { data } = useLoad(() => api.urges(from, to), [from, to]);
  const u: UrgeSummary | null | undefined = data;
  const total = u ? u.blocked + u.resisted + u.opened : 0;
  const parts = u
    ? [
        { label: "Blocked", n: u.blocked, color: "bg-rose-500" },
        { label: "Let go", n: u.resisted, color: "bg-emerald-500" },
        { label: "Opened anyway", n: u.opened, color: "bg-amber-500" },
      ]
    : [];
  return (
    <Card title="Urges" action={<Wind size={15} className="text-indigo-500" />}>
      {!u || total === 0 ? (
        <p className="py-6 text-center text-sm text-slate-500">
          No urges in this period. Times you reach for something blocked, or answer a pause, show up here.
        </p>
      ) : (
        <>
          <div className="flex items-baseline gap-2">
            <span className="tabular text-2xl font-semibold">{total}</span>
            <span className="text-sm text-slate-500">times you reached for a distraction</span>
          </div>
          <div className="mt-3 flex h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            {parts.map((p) => p.n > 0 && <div key={p.label} className={p.color} style={{ width: `${(p.n / total) * 100}%` }} />)}
          </div>
          <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-500">
            {parts.map((p) => (
              <span key={p.label}>
                <span className={cx("mr-1.5 inline-block h-2 w-2 rounded-full", p.color)} />
                {p.label} <span className="tabular font-medium text-slate-700 dark:text-slate-200">{p.n}</span>
              </span>
            ))}
          </div>
          {u.top.length > 0 && (
            <ul className="mt-3 divide-y divide-slate-100 text-sm dark:divide-slate-800/60">
              {u.top.map((t) => (
                <li key={t.kind + t.name} className="flex items-center gap-2 py-1.5">
                  {t.kind === "app" ? <AppWindow size={14} className="text-slate-400" /> : <Globe size={14} className="text-slate-400" />}
                  <span className="min-w-0 flex-1 truncate">{t.name}</span>
                  <span className="tabular text-slate-500">{t.count}×</span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </Card>
  );
}
