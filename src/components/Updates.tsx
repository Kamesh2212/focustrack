import { useEffect, useState } from "react";
import { Download, RefreshCw } from "lucide-react";
import { api, isTauri } from "../lib/api";
import { isPhone, usePlatform } from "../lib/platform";
import type { UpdateInfo } from "../lib/types";
import { Button } from "./ui";
import { SettingRow } from "./settings/shared";

const CHECK_EVERY_MS = 12 * 60 * 60 * 1000;
const DISMISSED = "ft-update-dismissed";

export function readLocal(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeLocal(key: string, value: string) {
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
        .then((u) => setUpdate(u && readLocal(DISMISSED) !== u.version ? u : null))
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
    <div role="status" className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[14px] bg-focus-soft px-4 py-3 text-[13px] text-focus-ink">
      <Download size={16} className="shrink-0" aria-hidden />
      <span className="min-w-0 flex-1">
        <b>FocusTrack {update.version}</b> is ready (you have {update.current}).
        {error && <span className="block text-distraction-ink">{error}</span>}
      </span>
      <Button
        onClick={() => {
          writeLocal(DISMISSED, update.version);
          setUpdate(null);
        }}
        title="Remind me about the next version"
      >
        Later
      </Button>
      <Button variant="primary" disabled={busy} onClick={() => install(update, setBusy, setError)}>
        {busy ? "Updating…" : update.downloadUrl ? "Download" : "Install"}
      </Button>
    </div>
  );
}

/** Settings: the version, and checking for updates by hand. */
export function UpdateRows() {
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
    <SettingRow
      title={`FocusTrack ${__APP_VERSION__}`}
      keywords="update version upgrade"
      desc={
        <>
          {state === "latest" && <span className="mr-1.5 font-medium text-ok-ink">Up to date.</span>}
          {state === "available" && update && (
            <span className="mr-1.5 font-medium text-focus-ink">{update.version} is available.</span>
          )}
          {phone || update?.downloadUrl
            ? "Checked twice a day. A new version downloads in your browser, and Android asks you to confirm the install."
            : "Checked twice a day. Only updates signed by FocusTrack install; FocusTrack closes and opens again."}
          {error && <span className="mt-1 block text-distraction-ink">{error}</span>}
        </>
      }
    >
      {state === "available" && update ? (
        <Button variant="primary" disabled={busy} onClick={() => install(update, setBusy, setError)}>
          <Download size={15} /> {busy ? "Updating…" : update.downloadUrl ? "Download" : "Update now"}
        </Button>
      ) : (
        <Button disabled={state === "checking" || !isTauri} onClick={check}>
          <RefreshCw size={15} className={state === "checking" ? "animate-spin" : undefined} />{" "}
          {state === "checking" ? "Checking…" : "Check now"}
        </Button>
      )}
    </SettingRow>
  );
}
