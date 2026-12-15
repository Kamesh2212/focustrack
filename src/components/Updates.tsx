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
 * checked), closes and installs it, then opens again. Phones (the update has a
 * link): FocusTrack downloads the APK, checks it and opens Android's installer;
 * if that fails, the link can still be opened in the browser.
 */
export async function runInstall(show: {
  busy: (b: boolean) => void;
  percent: (p: number | null) => void;
  error: (e: string | null) => void;
}) {
  show.error(null);
  show.percent(null);
  show.busy(true);
  try {
    await api.installUpdate(show.percent);
  } catch (e) {
    show.error(String(e));
  }
  show.busy(false);
}

function useInstall() {
  const [busy, setBusy] = useState(false);
  const [percent, setPercent] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const install = () => runInstall({ busy: setBusy, percent: setPercent, error: setError });
  const openInBrowser = (url: string) => api.openUrl(url).catch((e) => setError(String(e)));
  return { busy, percent, error, setError, install, openInBrowser };
}

const progress = (percent: number | null) => (percent === null ? "Updating…" : `Downloading… ${percent}%`);

/** A slim banner on every page when a newer FocusTrack is available. */
export function UpdateBanner() {
  const [update, setUpdate] = useState<UpdateInfo | null>(null);
  const { busy, percent, error, install, openInBrowser } = useInstall();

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
      percent={percent}
      error={error}
      onLater={() => laterUpdate(update, () => setUpdate(null))}
      onInstall={install}
      onBrowser={openInBrowser}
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
  percent = null,
  error,
  onLater,
  onInstall,
  onBrowser,
}: {
  update: UpdateInfo;
  busy: boolean;
  percent?: number | null;
  error: string | null;
  onLater: () => void;
  onInstall: () => void;
  onBrowser: (url: string) => void;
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
    <div className={phone ? "ml-auto flex flex-wrap justify-end gap-2.5" : "flex gap-2.5"}>
      <Button size={size} onClick={onLater}>
        Later
      </Button>
      {error && update.downloadUrl && (
        <Button size={size} onClick={() => onBrowser(update.downloadUrl!)}>
          Open in browser
        </Button>
      )}
      <Button size={size} variant="primary" disabled={busy} onClick={onInstall}>
        {busy ? progress(percent) : update.downloadUrl ? "Update" : "Install"}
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
  const { busy, percent, error, setError, install, openInBrowser } = useInstall();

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
            ? "Checked twice a day. FocusTrack downloads a new version, and Android asks you to confirm the install."
            : "Checked twice a day. Only updates signed by FocusTrack install; FocusTrack closes and opens again."}
          {error && <span className="mt-1 block text-distraction-ink">{error}</span>}
        </>
      }
    >
      {state === "available" && update ? (
        <div className="flex flex-wrap justify-end gap-2.5">
          {error && update.downloadUrl && (
            <Button size={phone ? "touch" : undefined} onClick={() => openInBrowser(update.downloadUrl!)}>
              Open in browser
            </Button>
          )}
          <Button size={phone ? "touch" : undefined} variant="primary" disabled={busy} onClick={install}>
            <Download size={15} /> {busy ? progress(percent) : update.downloadUrl ? "Update" : "Update now"}
          </Button>
        </div>
      ) : (
        <Button size={phone ? "touch" : undefined} disabled={state === "checking" || !isTauri} onClick={check}>
          <RefreshCw size={15} className={state === "checking" ? "animate-spin" : undefined} />{" "}
          {state === "checking" ? "Checking…" : "Check now"}
        </Button>
      )}
    </SettingRow>
  );
}
