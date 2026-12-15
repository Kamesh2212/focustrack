import { ShieldAlert } from "lucide-react";
import { useState } from "react";
import { usePhraseGate } from "../PhraseConfirm";
import { api } from "../../lib/api";
import type { AdminMode } from "../../lib/types";
import { Button, ErrorNote, Toggle, cx } from "../ui";
import { SettingRow, SELECT, type BrowserLoad, type CardProps, type Run } from "./shared";

/** Running as administrator, to block games that do. Windows only. */
export function AdminModeRow({ admin, run }: { admin: AdminMode | null; run: Run }) {
  const state = admin?.enabled
    ? admin.elevated
      ? "On: FocusTrack is running as administrator."
      : admin.needsRepair
        ? "On, but it needs a repair."
        : "On: restart FocusTrack to apply."
    : "Off.";
  return (
    <SettingRow
      title="Administrator mode"
      desc={`${state} Needed to close games that run as administrator, like Genshin Impact, and to block sites in every browser. Turning it on asks Windows for permission once and starts FocusTrack that way at sign-in.`}
      keywords="admin elevated games"
      below={
        admin?.needsRepair && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] bg-distraction-soft px-4 py-3 text-[13px] text-distraction-ink">
            <p className="min-w-0 flex-[1_1_300px]">
              FocusTrack is running without administrator rights: its start-up task is from an older version, which Windows
              doesn&apos;t start on battery. Repair it once (Windows asks for permission) and it starts as administrator every
              time.
            </p>
            <Button variant="danger" onClick={() => run(() => api.enableAdminMode())}>
              <ShieldAlert size={15} /> Repair
            </Button>
          </div>
        )
      }
    >
      {admin?.enabled ? (
        <Button onClick={() => run(() => api.disableAdminMode(), "Administrator mode turned off.")}>Turn off</Button>
      ) : (
        <Button variant="primary" onClick={() => run(() => api.enableAdminMode())}>
          <ShieldAlert size={15} /> Turn on
        </Button>
      )}
    </SettingRow>
  );
}

function everyBrowserDesc(b: NonNullable<BrowserLoad["data"]>): string {
  const sb = b.systemBlocking;
  if (!sb.elevated) return "Private windows too, even without the extension. Needs Administrator mode.";
  if (sb.error) return sb.error;
  if (!sb.enabled) return "Off: only browsers with the extension block sites.";
  return sb.sites > 0
    ? `On: ${sb.sites} site${sb.sites === 1 ? "" : "s"} blocked in every browser right now. A page already open keeps working until you reload it.`
    : "On: blocked sites can't open in any browser, private windows included. Nothing is blocked right now.";
}

/** How many +15 minute extensions a day. In Settings on computers, on Guardrails on phones. */
export function ExtensionsRow({ value, onSaved, touch }: { value: number; onSaved: () => void; touch?: boolean }) {
  const gate = usePhraseGate();
  const [error, setError] = useState<string | null>(null);
  const change = (n: number) => {
    setError(null);
    gate.run((phrase) => api.setOverridesPerDay(n, phrase), onSaved, setError);
  };
  return (
    <SettingRow
      below={
        <>
          <ErrorNote error={error} />
          {gate.prompt}
        </>
      }
      title="+15 min extensions a day"
      desc="How often you can extend a limit that has blocked. None makes limits strict."
      keywords="limit extensions override strict"
    >
      <select
        aria-label="+15 min extensions a day"
        value={value}
        onChange={(e) => change(Number(e.target.value))}
        className={cx(SELECT, touch && "min-h-11")}
      >
        {[0, 1, 2, 3, 5].map((n) => (
          <option key={n} value={n}>
            {n === 0 ? "None (strict)" : `${n} a day`}
          </option>
        ))}
      </select>
    </SettingRow>
  );
}

/** Limit extensions, administrator mode and blocking sites in every browser. Windows only. */
export function BlockingRows({
  s,
  run,
  admin,
  browser,
}: CardProps & { admin: AdminMode | null; browser: BrowserLoad }) {
  const b = browser.data;
  return (
    <>
      <ExtensionsRow value={s.overridesPerDay} onSaved={() => run(async () => {})} />
      <AdminModeRow admin={admin} run={run} />
      {b && (
        <SettingRow
          title="Block websites in every browser"
          desc={everyBrowserDesc(b)}
          keywords="private incognito hosts"
          below={
            b.systemBlocking.stale && (
              <div className="flex flex-wrap items-center gap-3 rounded-[14px] bg-distraction-soft px-4 py-3 text-xs text-distraction-ink">
                <span className="min-w-0 flex-1">
                  Some sites are still blocked in every browser from an earlier block (FocusTrack didn&apos;t stop cleanly).
                  Removing them needs administrator permission once.
                </span>
                <Button onClick={() => run(async () => { await api.clearSiteBlocks(); browser.reload(); }, "Sites unblocked.")}>
                  Unblock them
                </Button>
              </div>
            )
          }
        >
          <Toggle
            label="Block websites in every browser"
            checked={b.systemBlocking.enabled}
            onChange={(on) => run(async () => { await api.setSystemSiteBlocking(on); browser.reload(); })}
          />
        </SettingRow>
      )}
    </>
  );
}
