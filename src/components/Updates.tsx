import { useEffect, useState } from "react";
import { Download, RefreshCw } from "lucide-react";
import { api, isTauri } from "../lib/api";
import { usePhoneLayout } from "../lib/nav";
import { isPhone, usePlatform } from "../lib/platform";
import type { UpdateInfo } from "../lib/types";
import { Banner, Button } from "./ui";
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
    // Browser preview: only with ?update (see mock.ts), and at once.
    const preview = !isTauri;
    if (preview && !new URLSearchParams(window.location.search).has("update")) return;
    const check = () =>
      api
        .checkUpdate()
        .then((u) => setUpdate(u && readLocal(DISMISSED) !== u.version ? u : null))
        .catch(() => {}); // offline: try again later
    const first = setTimeout(check, preview ? 0 : 15000); // not while the app is starting
    const again = setInterval(check, CHECK_EVERY_MS);
    return () => {
      clearTimeout(first);
      clearInterval(again);
    };
  }, []);

  if (!update) return null;
  return (
    <UpdateBannerView
      update={update}
      busy={busy}
      error={error}
      onLater={() => laterUpdate(update, () => setUpdate(null))}
      onInstall={() => install(update, setBusy, setError)}
    />
  );
}

/** Later: don't show this version again (the next one shows). */
export function laterUpdate(u: UpdateInfo, hide: () => void) {
  writeLocal(DISMISSED, u.version);
  hide();
}

export function UpdateBannerView({
  update,
  busy,
  error,
  onLater,
  onInstall,
}: {
  update: UpdateInfo;
  busy: boolean;
  error: string | null;
  onLater: () => void;
  onInstall: () => void;
}) {
  const phone = usePhoneLayout();
  const size = phone ? "touch" : "sm";
  const text = (
    <span className={phone ? "min-w-[10rem] flex-1" : "min-w-[12rem] flex-1"}>
      FocusTrack {update.version} is ready.{!update.downloadUrl && " It restarts in a few seconds."}
      {error && <span className="block text-distraction-ink">{error}</span>}
    </span>
  );
  const actions = (
    <div className={phone ? "ml-auto flex gap-2.5" : "flex gap-2.5"}>
      <Button size={size} onClick={onLater}>
        Later
      </Button>
      <Button size={size} variant="primary" disabled={busy} onClick={onInstall}>
        {busy ? "Updating…" : !update.downloadUrl ? "Install" : phone ? "Download APK" : "Download"}
      </Button>
    </div>
  );
  if (phone)
    return (
      <div role="status">
        <Banner icon={Download}>
          {text}
          {actions}
        </Banner>
      </div>
    );
  return (
    <div role="status" className="mb-4 flex flex-wrap items-center gap-x-2.5 gap-y-2 rounded-[14px] bg-focus-soft px-4 py-3 text-[13px] text-focus-ink">
      {text}
      {actions}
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
        <Button size={phone ? "touch" : undefined} variant="primary" disabled={busy} onClick={() => install(update, setBusy, setError)}>
          <Download size={15} /> {busy ? "Updating…" : update.downloadUrl ? "Download" : "Update now"}
        </Button>
      ) : (
        <Button size={phone ? "touch" : undefined} disabled={state === "checking" || !isTauri} onClick={check}>
          <RefreshCw size={15} className={state === "checking" ? "animate-spin" : undefined} />{" "}
          {state === "checking" ? "Checking…" : "Check now"}
        </Button>
      )}
    </SettingRow>
  );
}
