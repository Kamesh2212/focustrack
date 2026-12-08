import { useState, type ReactNode } from "react";
import { CloudOff, Copy, Download, KeyRound, Loader2, LockKeyhole, RefreshCw } from "lucide-react";
import { api } from "../lib/api";
import { useLoad } from "../lib/hooks";
import { since } from "../lib/devices";
import { openPage } from "../lib/nav";
import type { SyncStatus } from "../lib/types";
import { Button, ConfirmButton, ErrorNote, Toggle, cx } from "./ui";
import { SELECT, SettingBlock, SettingRow } from "./settings/shared";

/** FocusTrack's hosted sync server (preview, on the project's own cloud server). */
const DEFAULT_SERVER = "https://sync.140-238-91-202.sslip.io";

const field =
  "w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900";


function StatusLine({ s }: { s: SyncStatus }) {
  if (s.state === "syncing")
    return (
      <span className="inline-flex items-center gap-1.5 text-indigo-600">
        <Loader2 size={14} className="animate-spin" /> Syncing…
      </span>
    );
  if (s.state === "error")
    return <span className="text-amber-600">Couldn't sync — will retry. {s.lastError}</span>;
  if (!s.enabled) return <span className="text-slate-500">Sync is paused on this device.</span>;
  return (
    <span className="text-slate-600 dark:text-slate-300">
      Synced {since(s.lastSync)}
      {s.pending > 0 && ` · ${s.pending} change${s.pending === 1 ? "" : "s"} waiting`}
    </span>
  );
}

function RecoveryKey({ value, onDone }: { value: string; onDone: () => void }) {
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);
  return (
    <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-950/40">
      <div className="mb-1 flex items-center gap-2 font-medium text-amber-900 dark:text-amber-200">
        <KeyRound size={16} /> Save your recovery key
      </div>
      <p className="mb-3 text-sm text-amber-900/80 dark:text-amber-200/80">
        Your data is encrypted with a key only your devices know. If you forget your password, this key is the{" "}
        <b>only</b> way to read your synced history. FocusTrack can't recover it for you. Write it down or keep it in a
        password manager.
      </p>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <code className="select-all break-all rounded bg-white px-2 py-1.5 font-mono text-sm dark:bg-slate-900">{value}</code>
        <Button
          onClick={() => {
            navigator.clipboard?.writeText(value).then(() => setCopied(true));
          }}
        >
          <Copy size={14} /> {copied ? "Copied" : "Copy"}
        </Button>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} /> I've saved my recovery key
      </label>
      <div className="mt-3">
        <Button variant="primary" disabled={!saved} onClick={onDone}>
          Done
        </Button>
      </div>
    </div>
  );
}

function SignInForm({ status, onSignedIn }: { status: SyncStatus; onSignedIn: (recoveryKey: string | null) => void }) {
  const [mode, setMode] = useState<"in" | "up">("in");
  const [server, setServer] = useState(status.server ?? DEFAULT_SERVER);
  const [email, setEmail] = useState(status.email ?? "");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [name, setName] = useState(status.deviceName);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setError(null);
    if (mode === "up" && password !== confirm) return setError("The passwords don't match");
    setBusy(true);
    try {
      if (mode === "up") onSignedIn(await api.syncSignUp(server, email, password, name));
      else {
        await api.syncSignIn(server, email, password, name);
        onSignedIn(null);
      }
      setPassword("");
      setConfirm("");
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-md">
      <div className="mb-3 inline-flex rounded-lg bg-slate-100 p-0.5 text-sm dark:bg-slate-800">
        {(["in", "up"] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setMode(m)}
            className={cx("rounded-md px-3 py-1", mode === m && "bg-white shadow-sm dark:bg-slate-900")}
          >
            {m === "in" ? "Sign in" : "Create account"}
          </button>
        ))}
      </div>
      <form
        className="space-y-2.5"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <label className="block text-sm">
          <span className="text-slate-500">Email</span>
          <input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} className={field} required />
        </label>
        <label className="block text-sm">
          <span className="text-slate-500">Password{mode === "up" && " (at least 10 characters)"}</span>
          <input
            type="password"
            autoComplete={mode === "up" ? "new-password" : "current-password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={field}
            required
          />
        </label>
        {mode === "up" && (
          <label className="block text-sm">
            <span className="text-slate-500">Confirm password</span>
            <input type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} className={field} required />
          </label>
        )}
        <label className="block text-sm">
          <span className="text-slate-500">Name for this device</span>
          <input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} className={field} required />
        </label>
        <details className="text-sm">
          <summary className="cursor-pointer text-slate-500">Server</summary>
          <input value={server} onChange={(e) => setServer(e.target.value)} className={cx(field, "mt-1.5 font-mono")} />
          <p className="mt-1 text-xs text-slate-500">
            FocusTrack&apos;s sync server is filled in. To use one you run yourself, enter its address: an <code>https://</code>{" "}
            address, or on your home network e.g. <code>http://192.168.1.20:8787</code>.
          </p>
        </details>
        <ErrorNote error={error} />
        <button
          type="submit"
          disabled={busy}
          className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
        >
          {busy && <Loader2 size={14} className="animate-spin" />}
          {busy ? (mode === "up" ? "Creating your encryption keys…" : "Signing in…") : mode === "up" ? "Create account and sync" : "Sign in and sync"}
        </button>
      </form>
    </div>
  );
}

const RETENTION: { days: number | null; label: string }[] = [
  { days: null, label: "Forever" },
  { days: 730, label: "2 years" },
  { days: 365, label: "1 year" },
  { days: 180, label: "6 months" },
  { days: 90, label: "3 months" },
  { days: 30, label: "30 days" },
];

const DELETE_RANGES: { value: string; label: string; days: number | null }[] = [
  { value: "all", label: "Everything", days: null },
  { value: "30", label: "Older than 30 days", days: 30 },
  { value: "90", label: "Older than 3 months", days: 90 },
  { value: "365", label: "Older than 1 year", days: 365 },
];

function daysAgo(n: number): string {
  const d = new Date(Date.now() - n * 86_400_000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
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
  /** Starting state (tests and previews). */
  initial?: { renaming?: string; note?: string; error?: string; recoveryKey?: string; password?: string };
}

/** The Account and sync rows for a status that has loaded. */
export function SyncRowsView({ s, retention, retentionLoading, reload, reloadRetention, initial = {} }: SyncRowsViewProps) {
  const [recoveryKey, setRecoveryKey] = useState<string | null>(initial.recoveryKey ?? null);
  const [renaming, setRenaming] = useState<string | null>(initial.renaming ?? null);
  const [range, setRange] = useState("all");
  const [password, setPassword] = useState(initial.password ?? "");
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

  if (recoveryKey)
    return (
      <SettingBlock title="Save your recovery key" keywords="account recovery key sync">
        <div className="py-3.5">
          <RecoveryKey value={recoveryKey} onDone={() => setRecoveryKey(null)} />
        </div>
      </SettingBlock>
    );

  if (!s.signedIn || s.state === "signed_out")
    return (
      <SettingBlock title="Sign in" keywords="account sign in create sync encrypted">
        <div className="py-4">
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <div className="space-y-3 text-sm text-slate-600 dark:text-slate-300">
            <div className="flex items-center gap-2 font-medium text-slate-900 dark:text-slate-100">
              <CloudOff size={16} /> Sync is off
            </div>
            {s.state === "signed_out" && <ErrorNote error={s.lastError} />}
            <p>
              Sign in to see your screen time from all your devices in one place. Each device keeps tracking on its own
              and syncs about once a minute when it's online.
            </p>
            <div className="flex gap-2.5 rounded-lg bg-slate-50 p-3 dark:bg-slate-800/50">
              <LockKeyhole size={16} className="mt-0.5 shrink-0 text-emerald-600" />
              <div>
                <b>End-to-end encrypted.</b> Your devices encrypt everything before it leaves this computer; the server
                can't read it. Synced: app names, website domains (never full addresses), times and durations, focus
                sessions, limits, goals, blocking profiles and the categories you pick. Never: keystrokes, window contents, notes or private browsing.
              </div>
            </div>
          </div>
          <SignInForm
            status={s}
            onSignedIn={(rk) => {
              setRecoveryKey(rk);
              reload();
            }}
          />
        </div>
        </div>
      </SettingBlock>
    );

  const deleteRange = DELETE_RANGES.find((x) => x.value === range) ?? DELETE_RANGES[0];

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
            Signing out keeps this device&apos;s own history and tracking. Data from your other devices is removed from this
            computer (it stays in your account).
          </>
        }
      >
        <ConfirmButton label="Sign out" confirmLabel="Yes, sign out" onConfirm={() => run("signout", () => api.syncSignOut())} />
      </SettingRow>

      <SettingRow title="Name for this device" desc="Shown on your other devices." keywords="rename device name">
        {renaming === null ? (
          <div className="flex min-w-0 items-center gap-3">
            <span className="min-w-0 truncate text-sm">{s.deviceName}</span>
            <Button onClick={() => setRenaming(s.deviceName)}>Rename</Button>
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
              className={cx(SELECT, "w-48 min-w-0 max-w-full")}
            />
            <Button variant="primary" disabled={!canRename(renaming) || busy === "rename"} onClick={saveName}>
              Save
            </Button>
            <Button onClick={() => setRenaming(null)}>Cancel</Button>
          </div>
        )}
      </SettingRow>

      <SettingRow title="Sync this device" desc="Turn off to keep this device's data on this device only." keywords="pause enable">
        <Toggle checked={s.enabled} label="Sync this device" onChange={(v) => run("enable", () => api.syncSetEnabled(v))} />
      </SettingRow>

      <SettingRow title="Last synced" desc={<StatusLine s={s} />} keywords="sync now status">
        <Button onClick={() => run("now", () => api.syncNow())} disabled={!s.enabled || busy === "now"}>
          <RefreshCw size={14} className={cx(busy === "now" && "animate-spin")} /> Sync now
        </Button>
      </SettingRow>

      <SettingRow
        title="Keep synced history"
        desc="Older history is deleted from the server automatically. History already on your devices isn't affected."
        keywords="retention"
      >
        <select
          value={retention === null ? "" : String(retention)}
          disabled={!!busy || retentionLoading}
          onChange={(e) => {
            const days = e.target.value === "" ? null : Number(e.target.value);
            run("retention", async () => {
              await api.syncSetRetention(days);
              reloadRetention();
              return days
                ? `History older than ${RETENTION.find((r) => r.days === days)?.label} is now deleted from the server.`
                : "Synced history is kept until you delete it.";
            });
          }}
          className={SELECT}
          aria-label="Keep synced history"
        >
          {RETENTION.map((r) => (
            <option key={r.label} value={r.days ?? ""}>
              {r.label}
            </option>
          ))}
        </select>
      </SettingRow>

      <SettingRow title="Export synced data" desc="Download everything in your account, decrypted, as a JSON file." keywords="download backup json">
        <Button disabled={!!busy} onClick={() => run("export", async () => `Saved to ${await api.syncExport()}`)}>
          {busy === "export" ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />} Export
        </Button>
      </SettingRow>

      <SettingRow
        title="Delete synced history"
        desc="Removes it from the server and from all your devices. Limits, goals and settings stay."
        keywords="clear erase"
      >
        <div className="flex flex-wrap items-center gap-2">
          <select value={range} onChange={(e) => setRange(e.target.value)} className={SELECT} aria-label="What to delete">
            {DELETE_RANGES.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </select>
          <ConfirmButton
            tone="danger"
            label="Delete…"
            confirmLabel="Delete from all devices"
            onConfirm={() =>
              run("delete", async () => {
                const n = await api.syncDeleteHistory(deleteRange.days === null ? null : daysAgo(deleteRange.days), null);
                return `Deleted ${n} record${n === 1 ? "" : "s"} from the server. Your other devices remove their copies when they next sync.`;
              })
            }
          />
        </div>
      </SettingRow>

      <SettingRow
        title="Delete account"
        desc="Deletes your account and everything stored in it, and signs out all your devices. History already on each device stays there until you clear it under Privacy and data."
        keywords="remove close account"
      >
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password"
            autoComplete="current-password"
            className={cx(SELECT, "w-44 min-w-0 max-w-full")}
            aria-label="Password to delete the account"
          />
          {password && (
            <ConfirmButton
              tone="danger"
              label="Delete account…"
              confirmLabel="Delete my account"
              onConfirm={() =>
                run("account", async () => {
                  await api.syncDeleteAccount(password);
                  setPassword("");
                })
              }
            />
          )}
        </div>
      </SettingRow>

      <SettingRow title="Linked devices" desc="Rename, pause or remove your devices on the Devices page." keywords="other devices computers phones">
        <Button onClick={() => openPage("devices")}>Open Devices</Button>
      </SettingRow>
    </>
  );
}

/** Settings → Account and sync (#59, #124): loads the status and draws its rows. */
export function SyncRows() {
  const { data: s, reload } = useLoad(() => api.syncStatus(), [], 3000);
  const signedIn = !!s?.signedIn;
  const retention = useLoad(() => (signedIn ? api.syncRetention() : Promise.resolve(null)), [signedIn]);
  if (!s) return null;
  return (
    <SyncRowsView
      s={s}
      retention={retention.data ?? null}
      retentionLoading={retention.loading}
      reload={reload}
      reloadRetention={retention.reload}
    />
  );
}
