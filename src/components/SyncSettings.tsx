import { useEffect, useState, type ReactNode } from "react";
import { CloudOff, Loader2, RefreshCw } from "lucide-react";
import { api, isTauri } from "../lib/api";
import { useBackToClose, useLoad } from "../lib/hooks";
import { logged } from "../lib/logged";
import { since } from "../lib/devices";
import { openPage } from "../lib/nav";
import { isPhone, usePlatform } from "../lib/platform";
import type { SyncStatus } from "../lib/types";
import { Button, ConfirmButton, ErrorNote, Toggle, cx } from "./ui";
import { RecoveryKey } from "./account/AccountForm";
import { PhoneSignIn, SyncPrivacyNote } from "./settings/SyncSignIn";
import { SELECT, SettingBlock, SettingRow, TOUCH_SELECT } from "./settings/shared";
import { SyncDataRows } from "./settings/SyncDataRows";

function StatusLine({ s }: { s: SyncStatus }) {
  if (s.state === "syncing")
    return (
      <span className="inline-flex items-center gap-1.5 text-focus-ink">
        <Loader2 size={14} className="animate-spin" /> Syncing…
      </span>
    );
  if (s.state === "error") return <span className="text-distraction-ink">Couldn't sync — will retry. {s.lastError}</span>;
  if (!s.enabled) return <span className="text-muted">Sync is paused on this device.</span>;
  return (
    <span className="text-muted">
      Synced {since(s.lastSync)}
      {s.pending > 0 && ` · ${s.pending} change${s.pending === 1 ? "" : "s"} waiting`}
    </span>
  );
}

/** What a key press in the rename box does. */
export function renameKey(key: string): "save" | "cancel" | null {
  if (key === "Enter") return "save";
  if (key === "Escape") return "cancel";
  return null;
}

/** A device name can be saved: not blank. */
export function canRename(name: string): boolean {
  return name.trim().length > 0;
}

/** What an action shows when it ends: its note when it worked, its error when it didn't. */
export interface Outcome {
  note: string | null;
  error: string | null;
}

/** Runs one sync action and words how it ended. */
export async function runAction(fn: () => Promise<string | void>): Promise<Outcome> {
  try {
    const msg = await fn();
    return { note: msg || null, error: null };
  } catch (e) {
    return { note: null, error: String(e) };
  }
}

export interface SyncRowsViewProps {
  s: SyncStatus;
  /** Days of synced history the server keeps (null: forever). */
  retention: number | null;
  retentionLoading?: boolean;
  reload: () => void;
  reloadRetention: () => void;
  /** On a phone sign-in is a full screen; on desktop a button opens the sign-in window (#125). */
  phone?: boolean;
  /** Starting state (tests and previews). */
  initial?: { renaming?: string; note?: string; error?: string; recoveryKey?: string; password?: string; signIn?: boolean };
}

/** The Account and sync rows for a status that has loaded. */
export function SyncRowsView({ s, retention, retentionLoading, reload, reloadRetention, phone = false, initial = {} }: SyncRowsViewProps) {
  const [recoveryKey, setRecoveryKey] = useState<string | null>(initial.recoveryKey ?? null);
  const [renaming, setRenaming] = useState<string | null>(initial.renaming ?? null);
  const [signIn, setSignIn] = useState(initial.signIn ?? false);
  // Phones: Back closes the sign-in screen, not the page.
  const signInScreen = useBackToClose(() => setSignIn(false));
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(initial.note ?? null);
  const [error, setError] = useState<string | null>(initial.error ?? null);

  const run = async (what: string, fn: () => Promise<string | void>) => {
    setBusy(what);
    setError(null);
    setNote(null);
    const out = await runAction(fn);
    setNote(out.note);
    setError(out.error);
    setBusy(null);
    reload();
  };

  const saveName = () => {
    if (renaming === null || !canRename(renaming)) return;
    const name = renaming.trim();
    run("rename", () => api.syncRenameDevice(name)).then(() => setRenaming(null));
  };

  // Above the rows, not in one, so the search can't hide it mid-action.
  const feedback: ReactNode = (error || note) && (
    <div className="pt-3.5">
      <ErrorNote error={error} />
      {note && (
        <div role="status" className="break-words rounded-[14px] bg-ok-soft px-4 py-2.5 text-sm text-ok-ink">
          {note}
        </div>
      )}
    </div>
  );

  const size = phone ? "touch" : undefined;
  const select = phone ? TOUCH_SELECT : SELECT;

  // The phone's sign-in screen stays up whatever the status turns into, until it's done or closed.
  if (phone && signIn)
    return (
      <PhoneSignIn
        status={s}
        recoveryKey={recoveryKey}
        onRecoveryKey={(rk) => {
          setRecoveryKey(rk);
          reload();
        }}
        onDone={() => {
          setRecoveryKey(null);
          signInScreen.back();
          reload();
        }}
        onClose={signInScreen.back}
      />
    );

  if (recoveryKey)
    return (
      <SettingBlock title="Save your recovery key" keywords="account recovery key sync">
        <div className="py-3.5">
          <RecoveryKey value={recoveryKey} onDone={() => setRecoveryKey(null)} />
        </div>
      </SettingBlock>
    );

  if (!s.signedIn || s.state === "signed_out") {
    if (phone)
      return (
        <SettingRow
          title="Sync your devices"
          desc="Sync is off. See screen time from all your devices in one place."
          keywords="account sign in create sync encrypted"
          below={s.state === "signed_out" && <ErrorNote error={s.lastError} />}
        >
          <Button size="touch" variant="primary" onClick={() => {
            if (phone) signInScreen.show();
            setSignIn(true);
          }}>
            Sign in
          </Button>
        </SettingRow>
      );
    return (
      <SettingBlock title="Sign in" keywords="account sign in create sync encrypted">
        <div className="py-4">
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <div className="min-w-0 space-y-3 text-sm text-muted">
              <div className="flex items-center gap-2 font-medium text-ink">
                <CloudOff size={16} /> Sync is off
              </div>
              {s.state === "signed_out" && <ErrorNote error={s.lastError} />}
              <p>
                Sign in to see your screen time from all your devices in one place. Each device keeps tracking on its own
                and syncs about once a minute when it's online.
              </p>
              <SyncPrivacyNote />
            </div>
            <div className="min-w-0">
              <Button variant="primary" onClick={() => api.showAccountWindow().catch(logged("Sync: open sign-in"))}>
                Sign in or create account
              </Button>
            </div>
          </div>
        </div>
      </SettingBlock>
    );
  }

  const device = phone ? "phone" : "computer";

  return (
    <>
      {feedback}
      <SettingRow
        title="Signed in as"
        keywords="account email sign out log out"
        desc={
          <>
            <span className="break-all text-ink">{s.email}</span>
            <br />
            <StatusLine s={s} />
            <br />
            Signing out keeps this device&apos;s own history and tracking. Data from your other devices is removed from this{" "}
            {device} (it stays in your account).
          </>
        }
      >
        <ConfirmButton size={size} label="Sign out" confirmLabel="Yes, sign out" onConfirm={() => run("signout", () => api.syncSignOut())} />
      </SettingRow>

      <SettingRow title="Name for this device" desc="Shown on your other devices." keywords="rename device name">
        {renaming === null ? (
          <div className="flex min-w-0 items-center gap-3">
            <span className="min-w-0 truncate text-sm">{s.deviceName}</span>
            <Button size={size} onClick={() => setRenaming(s.deviceName)}>Rename</Button>
          </div>
        ) : (
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <input
              value={renaming}
              maxLength={40}
              aria-label="Name for this device"
              autoFocus
              onChange={(e) => setRenaming(e.target.value)}
              onKeyDown={(e) => {
                const k = renameKey(e.key);
                if (k) e.preventDefault();
                if (k === "save") saveName();
                if (k === "cancel") setRenaming(null);
              }}
              className={cx(select, "w-48 min-w-0 max-w-full")}
            />
            <Button size={size} variant="primary" disabled={!canRename(renaming) || busy === "rename"} onClick={saveName}>
              Save
            </Button>
            <Button size={size} onClick={() => setRenaming(null)}>Cancel</Button>
          </div>
        )}
      </SettingRow>

      <SettingRow title="Sync this device" desc="Turn off to keep this device's data on this device only." keywords="pause enable">
        <Toggle touch={phone} checked={s.enabled} label="Sync this device" onChange={(v) => run("enable", () => api.syncSetEnabled(v))} />
      </SettingRow>

      <SettingRow title="Last synced" desc={<StatusLine s={s} />} keywords="sync now status">
        <Button size={size} onClick={() => run("now", () => api.syncNow())} disabled={!s.enabled || busy === "now"}>
          <RefreshCw size={14} className={cx(busy === "now" && "animate-spin")} /> Sync now
        </Button>
      </SettingRow>

      <SyncDataRows
        retention={retention}
        retentionLoading={retentionLoading}
        reloadRetention={reloadRetention}
        busy={busy}
        run={run}
        initialPassword={initial.password}
        touch={phone}
      />

      <SettingRow title="Linked devices" desc="Rename, pause or remove your devices on the Devices page." keywords="other devices computers phones">
        <Button size={size} onClick={() => openPage("devices")}>Open Devices</Button>
      </SettingRow>
    </>
  );
}

/** Settings → Account and sync (#59, #124): loads the status and draws its rows. */
export function SyncRows() {
  const { data: s, reload } = useLoad(() => api.syncStatus(), [], 3000);
  const signedIn = !!s?.signedIn;
  const retention = useLoad(() => (signedIn ? api.syncRetention() : Promise.resolve(null)), [signedIn]);
  const platform = usePlatform();

  // The sign-in window says when the account changed (#125).
  useEffect(() => {
    if (!isTauri) return;
    let off: (() => void) | undefined;
    let gone = false;
    (async () => {
      const { listen } = await import("@tauri-apps/api/event");
      const un = await listen("ft-sync-changed", () => reload());
      if (gone) un();
      else off = un;
    })();
    return () => {
      gone = true;
      off?.();
    };
  }, [reload]);

  // Wait for the platform so a phone never shows the desktop button.
  if (!s || platform === null) return null;
  return (
    <SyncRowsView
      phone={isPhone(platform)}
      s={s}
      retention={retention.data ?? null}
      retentionLoading={retention.loading}
      reload={reload}
      reloadRetention={retention.reload}
    />
  );
}
