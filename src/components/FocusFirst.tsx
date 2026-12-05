import { useEffect, useState } from "react";
import { CheckCircle2, Lock, Sunrise } from "lucide-react";
import { api } from "../lib/api";
import { logged } from "../lib/logged";
import { useLoad } from "../lib/hooks";
import { fmtDuration } from "../lib/format";
import type { FocusFirstConfig, FocusFirstStatus } from "../lib/types";
import { Button, Card, ErrorNote, Toggle, cx } from "./ui";

const HOURS = [30, 60, 90, 120, 180, 240, 360];

function stateText(s: FocusFirstStatus): string {
  if (!s.config.enabled) return "Off";
  if (!s.appliesToday) return s.config.devices.length > 0 ? "Not on this device" : "Not today (weekdays only)";
  if (s.skippedToday) return "Skipped today: everything is open";
  if (s.blocking) return `Blocking until you've done ${fmtDuration(s.targetSecs - s.productiveSecs)} more`;
  return "Earned for today: everything is open";
}

/** Focus first: block distracting apps and sites each day until the productive time is done. */
export function FocusFirstCard() {
  const { data: s, reload } = useLoad(() => api.focusFirst(), [], 15000);
  const profiles = useLoad(() => api.profiles(), []);
  // Which devices it applies on: only worth asking with more than one.
  const sync = useLoad(() => api.syncStatus(), []);
  const devices = useLoad(() => (sync.data?.signedIn ? api.syncDevices() : Promise.resolve([])), [sync.data?.signedIn]);
  const [error, setError] = useState<string | null>(null);
  // An action that needs the stop phrase, waiting for it.
  const [pending, setPending] = useState<((phrase: string) => Promise<FocusFirstStatus>) | null>(null);
  const [phrase, setPhrase] = useState("");

  const run = async (action: (phrase?: string) => Promise<FocusFirstStatus>) => {
    setError(null);
    try {
      await action();
      reload();
    } catch (e) {
      const msg = String(e);
      if (msg.includes("I want to give up")) {
        setPending(() => (p: string) => action(p));
        setPhrase("");
      } else {
        setError(msg);
      }
    }
  };
  const save = (change: Partial<FocusFirstConfig>, profileId?: number) =>
    s && run((p) => api.setFocusFirst({ ...s.config, ...change }, profileId ?? s.profileId, p));

  if (!s) return null;
  const pct = s.targetSecs ? Math.min(100, (s.productiveSecs / s.targetSecs) * 100) : 0;
  const field = "rounded-md border border-slate-200 bg-white px-2 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900";

  return (
    <Card title="Focus first">
      <div className="flex flex-wrap items-start justify-between gap-3 text-sm">
        <p className="max-w-xl text-slate-600 dark:text-slate-300">
          Every day, distracting apps and websites stay blocked until you&apos;ve done your productive time (apps and sites
          in productive categories, on any of your devices). Then the rest of the day is yours.
        </p>
        <Toggle label="Focus first" checked={s.config.enabled} onChange={(on) => save({ enabled: on })} />
      </div>
      <ErrorNote error={error} />

      {s.config.enabled && (
        <>
          <div className="mt-4 flex flex-wrap gap-x-6 gap-y-3 text-sm">
            <label className="flex items-center gap-2">
              <span className="text-slate-500">Productive time first</span>
              <select value={s.config.mins} onChange={(e) => save({ mins: Number(e.target.value) })} className={field}>
                {HOURS.map((m) => (
                  <option key={m} value={m}>
                    {fmtDuration(m * 60)}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-2">
              <span className="text-slate-500">Blocks</span>
              <select value={s.profileId ?? ""} onChange={(e) => save({}, Number(e.target.value))} className={field}>
                {profiles.data?.map((p) => (
                  <option key={p.id!} value={p.id!}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={s.config.weekdaysOnly} onChange={(e) => save({ weekdaysOnly: e.target.checked })} />
              Weekdays only
            </label>
          </div>

          {(devices.data?.length ?? 0) > 1 && (
            <div className="mt-3 text-sm">
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-slate-500">Applies on</span>
                <label className="flex items-center gap-1.5">
                  <input type="radio" name="ff-devices" checked={s.config.devices.length === 0} onChange={() => save({ devices: [] })} />
                  All my devices
                </label>
                <label className="flex items-center gap-1.5">
                  <input
                    type="radio"
                    name="ff-devices"
                    checked={s.config.devices.length > 0}
                    onChange={() => save({ devices: (devices.data ?? []).filter((d) => d.current).map((d) => d.id) })}
                  />
                  Only some
                </label>
              </div>
              {s.config.devices.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5 pl-1">
                  {devices.data!.map((d) => {
                    const on = s.config.devices.includes(d.id);
                    return (
                      <label key={d.id} className="flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={on}
                          onChange={() => {
                            const next = on ? s.config.devices.filter((x) => x !== d.id) : [...s.config.devices, d.id];
                            // Unticking the last one means every device; ask for that explicitly instead.
                            if (next.length > 0) save({ devices: next });
                          }}
                        />
                        {d.name}
                        {d.current && <span className="text-xs text-slate-500">(this device)</span>}
                      </label>
                    );
                  })}
                </div>
              )}
              {!s.appliesToday && s.config.devices.length > 0 && !devices.data!.some((d) => d.current && s.config.devices.includes(d.id)) && (
                <p className="mt-1.5 text-xs text-slate-500">Not on this device: nothing is blocked here.</p>
              )}
            </div>
          )}

          <div className="mt-4">
            <div className="mb-1 flex items-center gap-2 text-sm">
              {s.blocking ? <Lock size={14} className="text-rose-500" /> : <CheckCircle2 size={14} className="text-emerald-500" />}
              <span className="font-medium">{stateText(s)}</span>
              <span className="tabular ml-auto text-slate-500">
                {fmtDuration(s.productiveSecs)} of {fmtDuration(s.targetSecs)}
              </span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div className={cx("h-full rounded-full", s.blocking ? "bg-indigo-500" : "bg-emerald-500")} style={{ width: `${Math.max(2, pct)}%` }} />
            </div>
          </div>

          {s.blocking && !pending && (
            <div className="mt-3">
              <Button onClick={() => run((p) => api.skipFocusFirst(p ?? ""))}>Skip today</Button>
            </div>
          )}
        </>
      )}

      {pending && (
        <div className="mt-3 rounded-lg border border-slate-200 p-3 text-sm dark:border-slate-700">
          <p className="mb-2 text-slate-600 dark:text-slate-300">
            Type <b>I want to give up</b> to continue. Focus first is there for the moments you&apos;d rather not.
          </p>
          <input value={phrase} onChange={(e) => setPhrase(e.target.value)} className={cx(field, "mb-2 w-full")} aria-label="Confirmation phrase" autoFocus />
          <div className="flex gap-2">
            <Button
              variant="danger"
              disabled={phrase.trim().toLowerCase() !== "i want to give up"}
              onClick={async () => {
                const action = pending;
                setPending(null);
                try {
                  await action(phrase);
                  reload();
                } catch (e) {
                  setError(String(e));
                }
              }}
            >
              Confirm
            </Button>
            <Button onClick={() => setPending(null)}>Keep going</Button>
          </div>
        </div>
      )}
    </Card>
  );
}

/** Dashboard: Focus first's progress while it blocks. */
export function FocusFirstBanner() {
  const [s, setS] = useState<FocusFirstStatus | null>(null);
  useEffect(() => {
    const load = () => api.focusFirst().then(setS).catch(logged("Focus first: load"));
    load();
    const t = setInterval(load, 30000);
    return () => clearInterval(t);
  }, []);
  if (!s?.blocking) return null;
  const pct = s.targetSecs ? Math.min(100, (s.productiveSecs / s.targetSecs) * 100) : 0;
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new CustomEvent("ft-navigate", { detail: "blocking" }))}
      aria-label="Open Focus first"
      className="mb-3 block w-full rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-left text-sm text-amber-900 hover:bg-amber-100 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100 dark:hover:bg-amber-950/60"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Sunrise size={16} />
        <span className="font-medium">Focus first: do something productive</span>
        <span className="opacity-80">
          {fmtDuration(s.targetSecs - s.productiveSecs)} to go, then distracting apps and sites open
        </span>
        <span className="tabular ml-auto font-medium">
          {fmtDuration(s.productiveSecs)} / {fmtDuration(s.targetSecs)}
        </span>
      </div>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-amber-200/60 dark:bg-amber-900/60">
        <div className="h-full rounded-full bg-amber-500" style={{ width: `${Math.max(2, pct)}%` }} />
      </div>
    </button>
  );
}
