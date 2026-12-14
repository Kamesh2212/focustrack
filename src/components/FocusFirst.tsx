import { useEffect, useState } from "react";
import { CheckCircle2, Lock, ShieldCheck } from "lucide-react";
import { api } from "../lib/api";
import { openGuardrailRules, usePhoneLayout } from "../lib/nav";
import { logged } from "../lib/logged";
import { useLoad } from "../lib/hooks";
import { fmtDuration } from "../lib/format";
import type { FocusFirstConfig, FocusFirstStatus } from "../lib/types";
import { Banner, Button, ErrorNote, FIELD, Meter, cx } from "./ui";
import { RuleHead } from "./guardrails/RuleHead";

const HOURS = [30, 60, 90, 120, 180, 240, 360];

function stateText(s: FocusFirstStatus): string {
  if (!s.config.enabled) return "Off";
  if (!s.appliesToday) return s.config.devices.length > 0 ? "Not on this device" : "Not today (weekdays only)";
  if (s.skippedToday) return "Skipped today: everything is open";
  if (s.blocking) return `Blocking until you've done ${fmtDuration(s.targetSecs - s.productiveSecs)} more`;
  return "Earned for today: everything is open";
}

/** Focus first: block distracting apps and sites each day until the productive time is done. */
export function FocusFirstRule({ onChange }: { onChange?: () => void }) {
  const { data: s, reload } = useLoad(() => api.focusFirst(), [], 15000);
  const profiles = useLoad(() => api.profiles(), []);
  // Which devices it applies on: only worth asking with more than one.
  const sync = useLoad(() => api.syncStatus(), []);
  const devices = useLoad(() => (sync.data?.signedIn ? api.syncDevices() : Promise.resolve([])), [sync.data?.signedIn]);
  const [error, setError] = useState<string | null>(null);
  // An action that needs the stop phrase, waiting for it.
  const [pending, setPending] = useState<((phrase: string) => Promise<FocusFirstStatus>) | null>(null);
  const [phrase, setPhrase] = useState("");
  const phone = usePhoneLayout();

  const run = async (action: (phrase?: string) => Promise<FocusFirstStatus>) => {
    setError(null);
    try {
      await action();
      reload();
      onChange?.();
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
  const field = cx(FIELD, "max-w-full", phone && "min-h-11");
  // Phones: every tick box and its label is a 44px target.
  const tap = phone && "min-h-11";
  const size = phone ? "touch" : undefined;

  return (
    <div className="flex flex-col gap-2">
      <RuleHead title="Focus first" checked={s.config.enabled} onChange={(on) => save({ enabled: on })}>
        Distractions stay blocked each day until you&apos;ve done {fmtDuration(s.targetSecs)} of productive time, on any device.
      </RuleHead>
      <ErrorNote error={error} />

      {s.config.enabled && (
        <>
          <Meter pct={pct} tone={s.blocking ? "focus" : "ok"} label={`${fmtDuration(s.productiveSecs)} of ${fmtDuration(s.targetSecs)} today`} />
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-muted">
            <span className="tabular">
              {fmtDuration(s.productiveSecs)} of {fmtDuration(s.targetSecs)} today
            </span>
            <span className={cx("flex items-center gap-1", s.blocking ? "text-focus-ink" : "text-ok-ink")}>
              {s.blocking ? <Lock size={12} /> : <CheckCircle2 size={12} />}
              {stateText(s)}
            </span>
          </div>

          <div className="mt-1 flex flex-col gap-2 text-sm">
            <label className="flex flex-wrap items-center gap-2">
              <span className="text-muted">Productive time first</span>
              <select value={s.config.mins} onChange={(e) => save({ mins: Number(e.target.value) })} className={field}>
                {HOURS.map((m) => (
                  <option key={m} value={m}>
                    {fmtDuration(m * 60)}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-wrap items-center gap-2">
              <span className="text-muted">Blocks</span>
              <select value={s.profileId ?? ""} onChange={(e) => save({}, Number(e.target.value))} className={field}>
                {profiles.data?.map((p) => (
                  <option key={p.id!} value={p.id!}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <label className={cx("flex items-center gap-2", tap)}>
              <input type="checkbox" checked={s.config.weekdaysOnly} onChange={(e) => save({ weekdaysOnly: e.target.checked })} />
              Weekdays only
            </label>
          </div>

          {(devices.data?.length ?? 0) > 1 && (
            <div className="text-sm">
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-muted">Applies on</span>
                <label className={cx("flex items-center gap-1.5", tap)}>
                  <input type="radio" name="ff-devices" checked={s.config.devices.length === 0} onChange={() => save({ devices: [] })} />
                  All my devices
                </label>
                <label className={cx("flex items-center gap-1.5", tap)}>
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
                      <label key={d.id} className={cx("flex items-center gap-1.5", tap)}>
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
                        {d.current && <span className="text-xs text-muted">(this device)</span>}
                      </label>
                    );
                  })}
                </div>
              )}
              {!s.appliesToday && s.config.devices.length > 0 && !devices.data!.some((d) => d.current && s.config.devices.includes(d.id)) && (
                <p className="mt-1.5 text-xs text-muted">Not on this device: nothing is blocked here.</p>
              )}
            </div>
          )}

          {s.blocking && !pending && (
            <div>
              <Button size={size} onClick={() => run((p) => api.skipFocusFirst(p ?? ""))}>Skip today</Button>
            </div>
          )}
        </>
      )}

      {pending && (
        <div className="rounded-2xl border border-line-strong bg-sunken p-3 text-sm">
          <p className="mb-2 text-muted">
            Type <b>I want to give up</b> to continue. Focus first is there for the moments you&apos;d rather not.
          </p>
          <input value={phrase} onChange={(e) => setPhrase(e.target.value)} className={cx(field, "mb-2 w-full")} aria-label="Confirmation phrase" autoFocus />
          <div className="flex gap-2">
            <Button
              size={size}
              variant="danger"
              disabled={phrase.trim().toLowerCase() !== "i want to give up"}
              onClick={async () => {
                const action = pending;
                setPending(null);
                try {
                  await action(phrase);
                  reload();
                  onChange?.();
                } catch (e) {
                  setError(String(e));
                }
              }}
            >
              Confirm
            </Button>
            <Button size={size} onClick={() => setPending(null)}>Keep going</Button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Dashboard: Focus first's progress while it blocks. */
export function FocusFirstBanner() {
  const phone = usePhoneLayout();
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
    <Banner icon={ShieldCheck} onClick={openGuardrailRules} label="Open Focus first">
      <span className="min-w-0 flex-1">
        <b className="font-semibold">Focus first is on</b> · distracting apps and sites open after {fmtDuration(s.targetSecs - s.productiveSecs)} more productive time
      </span>
      {/* Phones: the bar gets its own row, so the text keeps the width. */}
      <span className={phone ? "w-full" : "w-40 max-w-full"}>
        <Meter pct={pct} label={`${fmtDuration(s.productiveSecs)} of ${fmtDuration(s.targetSecs)}`} />
      </span>
    </Banner>
  );
}
