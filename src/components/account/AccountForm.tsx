import { useState, type ReactNode } from "react";
import { ChevronRight, Copy, KeyRound, Loader2 } from "lucide-react";
import { api } from "../../lib/api";
import { usePhoneLayout } from "../../lib/nav";
import type { SyncStatus } from "../../lib/types";
import { Button, ErrorNote, Segmented, cx } from "../ui";

/** FocusTrack's hosted sync server (preview, on the project's own cloud server). */
export const DEFAULT_SERVER = "https://sync.140-238-91-202.sslip.io";

export type AccountMode = "in" | "up";

export interface AccountFields {
  server: string;
  email: string;
  password: string;
  confirm: string;
  name: string;
}

/** How a submit ended: an error to show, or signed in (with a recovery key after creating an account). */
export type AccountResult = { error: string } | { recoveryKey: string | null };

/** The sync calls the form makes (the real api, or a stand-in in tests). */
export type AccountApi = Pick<typeof api, "syncSignIn" | "syncSignUp">;

/** Signs in or creates the account. Mismatched passwords never reach the server. */
export async function submitAccount(mode: AccountMode, f: AccountFields, calls: AccountApi = api): Promise<AccountResult> {
  if (mode === "up" && f.password !== f.confirm) return { error: "The passwords don't match" };
  try {
    if (mode === "up") return { recoveryKey: await calls.syncSignUp(f.server, f.email, f.password, f.name) };
    await calls.syncSignIn(f.server, f.email, f.password, f.name);
    return { recoveryKey: null };
  } catch (e) {
    return { error: String(e) };
  }
}

const INPUT =
  "w-full min-w-0 rounded-[10px] border border-line-strong bg-sunken px-3 text-sm text-ink focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus";

function Field({ id, label, hint, children }: { id: string; label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-xs text-muted">
        {label}
        {hint && <span className="text-muted/80"> · {hint}</span>}
      </label>
      {children}
    </div>
  );
}

/** Shown once after creating an account: the only way back in without the password. */
export function RecoveryKey({ value, onDone }: { value: string; onDone: () => void }) {
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);
  const phone = usePhoneLayout();
  const size = phone ? "touch" : undefined;
  return (
    <div className="rounded-[14px] border border-distraction/40 bg-distraction-soft p-4">
      <div className="mb-1 flex items-center gap-2 font-medium text-distraction-ink">
        <KeyRound size={16} /> Save your recovery key
      </div>
      <p className="mb-3 text-sm text-ink">
        Your data is encrypted with a key only your devices know. If you forget your password, this key is the{" "}
        <b>only</b> way to read your synced history. FocusTrack can&apos;t recover it for you. Write it down or keep it in a
        password manager.
      </p>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <code className="select-all break-all rounded-lg bg-canvas px-2 py-1.5 font-mono text-sm text-ink">{value}</code>
        <Button
          size={size}
          onClick={() => {
            navigator.clipboard?.writeText(value).then(() => setCopied(true));
          }}
        >
          <Copy size={14} /> {copied ? "Copied" : phone ? "Copy recovery key" : "Copy"}
        </Button>
      </div>
      <label className={cx("flex items-center gap-2 text-sm", phone && "min-h-11")}>
        <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} /> I&apos;ve saved my recovery key
      </label>
      <div className="mt-3">
        <Button size={size} variant="primary" disabled={!saved} onClick={onDone}>
          Done
        </Button>
      </div>
    </div>
  );
}

export interface AccountFormProps {
  /** Sign-in defaults: server, email and device name. */
  status: SyncStatus;
  /** Signed in, or the recovery key was saved after creating an account. */
  onDone: () => void;
  /**
   * Hands the new recovery key to the parent instead of showing it here (Settings on a phone, whose
   * form disappears once the status turns signed in). Without it the form shows the key until Done.
   */
  onRecoveryKey?: (key: string) => void;
  /** "window": the sign-in window's full-width layout; "inline": inside Settings. */
  variant?: "window" | "inline";
  /** Starting state (tests and previews). */
  initial?: { mode?: AccountMode; recoveryKey?: string; error?: string; serverOpen?: boolean };
}

/** Sign in or create a sync account (#59, #125): the sign-in window and Settings on a phone. */
export function AccountForm({ status, onDone, onRecoveryKey, variant = "window", initial = {} }: AccountFormProps) {
  const [mode, setMode] = useState<AccountMode>(initial.mode ?? "in");
  const [server, setServer] = useState(status.server ?? DEFAULT_SERVER);
  const [email, setEmail] = useState(status.email ?? "");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [name, setName] = useState(status.deviceName);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(initial.error ?? null);
  const [recoveryKey, setRecoveryKey] = useState<string | null>(initial.recoveryKey ?? null);

  const phone = usePhoneLayout();
  const input = cx(INPUT, phone ? "h-12" : "h-[38px]");

  if (recoveryKey) return <RecoveryKey value={recoveryKey} onDone={onDone} />;

  const submit = async () => {
    setError(null);
    setBusy(true);
    const out = await submitAccount(mode, { server, email, password, confirm, name });
    setBusy(false);
    if ("error" in out) return setError(out.error);
    setPassword("");
    setConfirm("");
    if (out.recoveryKey === null) onDone();
    else if (onRecoveryKey) onRecoveryKey(out.recoveryKey);
    else setRecoveryKey(out.recoveryKey);
  };

  const id = (f: string) => `account-${variant}-${f}`;

  return (
    <form
      className={cx("flex min-w-0 flex-col gap-3.5", variant === "inline" && "max-w-md")}
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <Segmented
        full={!phone}
        touch={phone}
        label="Account"
        value={mode}
        onChange={(m) => {
          setMode(m);
          setError(null);
        }}
        options={[
          { value: "in", label: "Sign in" },
          { value: "up", label: "Create account" },
        ]}
      />
      <Field id={id("email")} label="Email">
        <input id={id("email")} type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} className={input} required />
      </Field>
      <Field id={id("password")} label="Password" hint={mode === "up" ? "at least 10 characters" : undefined}>
        <input
          id={id("password")}
          type="password"
          autoComplete={mode === "up" ? "new-password" : "current-password"}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className={input}
          required
        />
      </Field>
      {mode === "up" && (
        <Field id={id("confirm")} label="Confirm password">
          <input id={id("confirm")} type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} className={input} required />
        </Field>
      )}
      <Field id={id("name")} label="Name for this device">
        <input id={id("name")} value={name} maxLength={40} onChange={(e) => setName(e.target.value)} className={input} required />
      </Field>
      <details className="group text-xs" open={initial.serverOpen}>
        <summary className={cx(phone && "min-h-11", "inline-flex cursor-pointer list-none items-center gap-1 rounded text-muted hover:text-ink [&::-webkit-details-marker]:hidden")}>
          Server <ChevronRight size={12} aria-hidden="true" className="transition-transform group-open:rotate-90" />
        </summary>
        <label htmlFor={id("server")} className="sr-only">
          Server
        </label>
        <input id={id("server")} value={server} onChange={(e) => setServer(e.target.value)} className={cx(input, "mt-2 font-mono")} />
        <p className="mt-1.5 leading-relaxed text-muted">
          FocusTrack&apos;s sync server is filled in. To use one you run yourself, enter its address: an <code>https://</code>{" "}
          address, or on your home network e.g. <code>http://192.168.1.20:8787</code>.
        </p>
      </details>
      <p className="text-xs leading-relaxed text-muted">End-to-end encrypted. Your password unlocks your data; the server can&apos;t read it or reset it.</p>
      {error && (
        <div className="-mb-4">
          <ErrorNote error={error} />
        </div>
      )}
      <button
        type="submit"
        disabled={busy}
        className={cx(phone ? "h-[52px]" : "h-10", "inline-flex w-full items-center justify-center gap-2 rounded-xl border border-focus bg-focus px-4 text-[13px] font-semibold text-on-focus hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:opacity-50")}
      >
        {busy && <Loader2 size={14} className="animate-spin" aria-hidden="true" />}
        {busy ? (mode === "up" ? "Creating your encryption keys…" : "Signing in…") : mode === "up" ? "Create account" : "Sign in"}
      </button>
    </form>
  );
}
