import { useEffect, useState } from "react";
import { Download, RefreshCw, X } from "lucide-react";
import { api, isTauri } from "../lib/api";
import { isPhone, usePlatform } from "../lib/platform";
import type { UpdateInfo } from "../lib/types";
import { Button, Card, cx } from "./ui";

const CHECK_EVERY_MS = 12 * 60 * 60 * 1000;
const DISMISSED = "ft-update-dismissed";

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Private mode or blocked storage: the banner just comes back next time.
  }
}

/**
 * Installs an update. Computers: FocusTrack downloads it (the signature is
 * checked), closes and installs it, then opens again. Phones: opens the APK
 * download; Android asks to confirm the install.
 */
async function install(u: UpdateInfo, setBusy: (b: boolean) => void, setError: (e: string | null) => void) {
  setError(null);
  if (u.downloadUrl) {
    await api.openUrl(u.downloadUrl).catch((e) => setError(String(e)));
    return;
  }
  setBusy(true);
  try {
    await api.installUpdate(); // FocusTrack closes during the install
  } catch (e) {
    setError(String(e));
  }
  setBusy(false);
}

/** A slim banner on every page when a newer FocusTrack is available. */
export function UpdateBanner() {
  const [update, setUpdate] = useState<UpdateInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isTauri) return;
    const check = () =>
      api
        .checkUpdate()
        .then((u) => setUpdate(u && read(DISMISSED) !== u.version ? u : null))
        .catch(() => {}); // offline: try again later
    const first = setTimeout(check, 15000); // not while the app is starting
    const again = setInterval(check, CHECK_EVERY_MS);
    return () => {
      clearTimeout(first);
      clearInterval(again);
    };
  }, []);

  if (!update) return null;
  return (
    <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-sm text-indigo-950 dark:border-indigo-900 dark:bg-indigo-950/50 dark:text-indigo-100">
      <Download size={16} className="shrink-0" />
      <span className="min-w-0 flex-1">
        <b>FocusTrack {update.version}</b> is available (you have {update.current}).
        {error && <span className="block text-rose-600 dark:text-rose-400">{error}</span>}
      </span>
      <Button variant="primary" disabled={busy} onClick={() => install(update, setBusy, setError)}>
        {busy ? "Updating…" : update.downloadUrl ? "Download" : "Update now"}
      </Button>
      <button
        onClick={() => {
          write(DISMISSED, update.version);
          setUpdate(null);
        }}
        className="rounded p-1 text-indigo-700 hover:bg-indigo-100 dark:text-indigo-300 dark:hover:bg-indigo-900"
        aria-label="Remind me later"
        title="Remind me about the next version"
      >
        <X size={15} />
      </button>
    </div>
  );
}

/** Settings: the version, and checking for updates by hand. */
export function UpdatesCard() {
  const phone = isPhone(usePlatform());
  const [state, setState] = useState<"idle" | "checking" | "latest" | "available">("idle");
  const [update, setUpdate] = useState<UpdateInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const check = async () => {
    setError(null);
    setState("checking");
    try {
      const u = await api.checkUpdate();
      setUpdate(u);
      setState(u ? "available" : "latest");
    } catch (e) {
      setError(String(e));
      setState("idle");
    }
  };

  return (
    <Card title="Updates">
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <div className="min-w-0">
          <div className="font-medium">
            FocusTrack {__APP_VERSION__}
            {state === "latest" && <span className="ml-2 font-normal text-emerald-600 dark:text-emerald-400">Up to date</span>}
            {state === "available" && update && (
              <span className="ml-2 font-normal text-indigo-600 dark:text-indigo-400">{update.version} is available</span>
            )}
          </div>
          <div className="mt-0.5 text-xs text-slate-500">
            {phone || update?.downloadUrl
              ? "Checked twice a day. A new version downloads in your browser, and Android asks you to confirm the install."
              : "Checked twice a day. Only updates signed by FocusTrack are installed; FocusTrack closes and opens again."}
          </div>
          {error && <div className={cx("mt-1 text-xs text-rose-600 dark:text-rose-400")}>{error}</div>}
        </div>
        {state === "available" && update ? (
          <Button variant="primary" disabled={busy} onClick={() => install(update, setBusy, setError)}>
            <Download size={15} /> {busy ? "Updating…" : update.downloadUrl ? "Download" : "Update now"}
          </Button>
        ) : (
          <Button disabled={state === "checking" || !isTauri} onClick={check}>
            <RefreshCw size={15} className={state === "checking" ? "animate-spin" : undefined} />{" "}
            {state === "checking" ? "Checking…" : "Check for updates"}
          </Button>
        )}
      </div>
    </Card>
  );
}
