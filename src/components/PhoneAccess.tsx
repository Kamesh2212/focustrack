import { useEffect, useState } from "react";
import { ShieldAlert, ShieldCheck, Smartphone } from "lucide-react";
import { api } from "../lib/api";
import { logged } from "../lib/logged";
import { isPhone, usePlatform } from "../lib/platform";
import { Button, Card } from "./ui";

/**
 * Phones: whether FocusTrack may read screen time (Android "Usage access"),
 * re-checked and imported whenever the app comes back to the front.
 */
export function usePhoneAccess(): { phone: boolean; granted: boolean | null; open: () => void } {
  const p = usePlatform();
  const phone = isPhone(p);
  const [granted, setGranted] = useState<boolean | null>(null);

  useEffect(() => {
    if (!phone) return;
    const check = () => {
      api
        .phoneUsageAccess()
        .then((g) => {
          setGranted(g);
          if (g) api.importPhoneUsage().catch(logged("Phone: import usage"));
        })
        .catch(() => setGranted(false));
    };
    check();
    const onVisible = () => document.visibilityState === "visible" && check();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [phone]);

  return {
    phone,
    granted,
    open: () => {
      api.openUsageAccess().catch(logged("Phone: open usage access"));
    },
  };
}

const WHY =
  "Android only shares which app is open and for how long — never what you do in it. FocusTrack keeps this on your phone and, if you sign in, syncs it end-to-end encrypted with your other devices.";

/** Dashboard banner until usage access is granted. */
export function PhoneAccessBanner() {
  const { phone, granted, open } = usePhoneAccess();
  if (!phone || granted !== false) return null;
  return (
    <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-sm text-indigo-900 dark:border-indigo-900 dark:bg-indigo-950/50 dark:text-indigo-100">
      <Smartphone size={18} className="shrink-0" />
      <div className="min-w-0 flex-1">
        <div className="font-medium">Let FocusTrack see your screen time</div>
        <div className="text-xs opacity-80">
          Turn on <b>Usage access</b> for FocusTrack in the next screen, then come back.
        </div>
      </div>
      <Button variant="primary" onClick={open}>
        Allow
      </Button>
    </div>
  );
}

/**
 * Phones: app blocking (#69) uses an Android accessibility service. Google Play
 * requires a clear explanation and the user's agreement before sending them
 * to turn it on, so the card shows both first.
 */
export function PhoneBlockingCard() {
  const p = usePlatform();
  const phone = p === "android";
  const [st, setSt] = useState<{ enabled: boolean; running: boolean; canRepair: boolean; xiaomi: boolean } | null>(null);
  const on = st?.enabled ?? null;
  // Switched on but not running: Android stopped it (it does when it kills FocusTrack).
  const stopped = !!st?.enabled && !st.running;
  const [repairing, setRepairing] = useState(false);
  const [asking, setAsking] = useState(false);
  // Sent to the settings once and it's still off: the switch was probably greyed out (#84).
  const [tried, setTried] = useState(false);

  useEffect(() => {
    if (!phone) return;
    const check = () =>
      api
        .phoneBlockingStatus()
        .then((v) => {
          setSt(v);
          // Blocking is on: the "focus is on" notification needs Android's permission.
          if (v.enabled) api.ensurePhoneNotifications().catch(logged("Phone: notifications"));
        })
        .catch(() => setSt(null));
    check();
    const onVisible = () => document.visibilityState === "visible" && check();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [phone]);

  if (!phone) return null;
  return (
    <Card title="App blocking on this phone">
      <div className="text-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="max-w-xl">
            <div className={stopped ? "font-medium text-rose-600 dark:text-rose-400" : "font-medium"}>
              {stopped ? "App blocking has stopped" : on ? "App blocking is on" : "App blocking is off"}
            </div>
            <div className="mt-0.5 text-xs text-slate-500">
              Blocks apps when their daily limit is used up, and the apps your focus session blocks. The phone app,
              emergency calls and Settings are never blocked.
            </div>
          </div>
          {!asking && (
            <Button onClick={() => (on ? api.openPhoneBlocking().catch(logged("Phone: open blocking")) : setAsking(true))}>{on ? "Manage" : "Turn on"}</Button>
          )}
        </div>
        {stopped && (
          <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-950 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-100">
            <div className="mb-1 flex items-center gap-1.5 font-medium">
              <ShieldAlert size={14} /> Apps aren&apos;t being blocked right now
            </div>
            <p>
              Android stopped FocusTrack&apos;s blocker
              {st?.xiaomi ? " (on Xiaomi, swiping FocusTrack away in Recents does that)" : ""} and left its switch on.{" "}
              {st?.canRepair ? (
                "FocusTrack can restart it."
              ) : (
                <>
                  To start it again, open <b>FocusTrack app blocking</b>, turn it <b>off</b>, then <b>on</b>.
                </>
              )}
            </p>
            <div className="mt-2">
              <Button
                variant="primary"
                disabled={repairing}
                onClick={async () => {
                  if (st?.canRepair) {
                    setRepairing(true);
                    await api.repairPhoneBlocking().catch(() => false);
                    setRepairing(false);
                    api.phoneBlockingStatus().then(setSt).catch(logged("Phone: blocking status"));
                  } else {
                    api.openPhoneBlocking().catch(logged("Phone: open blocking"));
                  }
                }}
              >
                {st?.canRepair ? (repairing ? "Restarting…" : "Restart it") : "Open settings"}
              </Button>
            </div>
          </div>
        )}
        {on && st?.xiaomi && (
          <div className="mt-3 rounded-lg border border-slate-200 p-3 text-xs text-slate-600 dark:border-slate-700 dark:text-slate-300">
            <div className="mb-1 font-medium text-slate-800 dark:text-slate-100">Keep it running on Xiaomi</div>
            <ul className="ml-4 list-disc space-y-0.5">
              <li>
                In <b>App info</b>: turn on <b>Autostart</b>, and set <b>Battery saver</b> to <b>No restrictions</b>.
              </li>
              <li>
                In <b>Recents</b>: press and hold FocusTrack and tap the <b>lock</b>, so swiping apps away doesn&apos;t stop it.
              </li>
            </ul>
            <div className="mt-2">
              <Button onClick={() => api.openAppInfo().catch(logged("Phone: open app info"))}>Open App info</Button>
            </div>
          </div>
        )}
        {!on && !asking && tried && (
          <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100">
            <div className="mb-1 font-medium">Switch greyed out, or nothing happened?</div>
            <p>
              Android blocks this switch for apps installed outside the Play Store until you allow it. Open <b>App info</b>,
              tap <b>⋮</b> (top right) → <b>Allow restricted settings</b>, then come back and tap <b>Turn on</b> again.
            </p>
            <p className="mt-1">
              On Xiaomi, Oppo, Vivo and similar phones, also set FocusTrack&apos;s <b>Battery saver</b> to <b>No restrictions</b>{" "}
              and turn on <b>Autostart</b> in App info, or the phone may switch the blocker off in the background.
            </p>
            <div className="mt-2">
              <Button onClick={() => api.openAppInfo().catch(logged("Phone: open app info"))}>Open App info</Button>
            </div>
          </div>
        )}
        {asking && (
          <div className="mt-3 rounded-lg border border-indigo-200 bg-indigo-50 p-3 text-indigo-950 dark:border-indigo-900 dark:bg-indigo-950/50 dark:text-indigo-100">
            <div className="mb-1 flex items-center gap-1.5 font-medium">
              <ShieldCheck size={15} /> FocusTrack uses Android's Accessibility service
            </div>
            <ul className="ml-4 list-disc space-y-1 text-xs">
              <li>
                <b>What it sees:</b> only which app is open (its name). Never what's on the screen, what you type or
                anything inside apps.
              </li>
              <li>
                <b>What it does:</b> shows FocusTrack's block screen over an app that is over its daily limit or blocked by
                your focus session.
              </li>
              <li>
                <b>Where it goes:</b> nowhere. It stays on this phone; it isn't sent to FocusTrack or anyone else.
              </li>
              <li>You can turn it off any time in Settings &gt; Accessibility.</li>
            </ul>
            <p className="mt-2 text-xs">
              On the next screen, open <b>FocusTrack app blocking</b> (on some phones under <b>Downloaded apps</b>) and turn it
              on.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                variant="primary"
                onClick={() => {
                  setAsking(false);
                  setTried(true);
                  api.openPhoneBlocking().catch(logged("Phone: open blocking"));
                }}
              >
                I agree, open settings
              </Button>
              <Button onClick={() => setAsking(false)}>Not now</Button>
            </div>
          </div>
        )}
      </div>
    </Card>
  );
}

/** Settings card on phones. */
export function PhoneAccessCard() {
  const { phone, granted, open } = usePhoneAccess();
  if (!phone) return null;
  return (
    <Card title="Phone screen time">
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <div className="max-w-xl">
          <div className="font-medium">{granted ? "Usage access is on" : "Usage access is off"}</div>
          <div className="mt-0.5 text-xs text-slate-500">{WHY}</div>
        </div>
        <Button onClick={open}>{granted ? "Manage" : "Turn on"}</Button>
      </div>
    </Card>
  );
}

/**
 * Phones: block websites in every browser and app (#84). A VPN that carries
 * only DNS lookups answers "no such site" for blocked sites; nothing else goes
 * through it. Explained before Android's VPN permission dialog.
 */
export function PhoneSitesCard() {
  const p = usePlatform();
  const phone = p === "android";
  const [s, setS] = useState<{ enabled: boolean; running: boolean } | null>(null);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = () => api.phoneSiteBlocking().then(setS).catch(logged("Phone: site blocking"));
  useEffect(() => {
    if (!phone) return;
    load();
    const onVisible = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [phone]);
  if (!phone || !s) return null;
  const set = async (on: boolean) => {
    setError(null);
    setAsking(false);
    try {
      await api.setPhoneSiteBlocking(on);
    } catch (e) {
      setError(String(e));
    }
    load();
  };
  return (
    <Card title="Website blocking on this phone">
      <div className="text-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="max-w-xl">
            <div className="font-medium">
              {s.enabled ? (s.running ? "Website blocking is on" : "Website blocking is starting…") : "Website blocking is off"}
            </div>
            <div className="mt-0.5 text-xs text-slate-500">
              Blocks the sites your focus session, Focus first or a used-up limit blocks, in every browser and app on this
              phone.
            </div>
          </div>
          {!asking && <Button onClick={() => (s.enabled ? set(false) : setAsking(true))}>{s.enabled ? "Turn off" : "Turn on"}</Button>}
        </div>
        {error && <p className="mt-2 text-xs text-rose-600">{error}</p>}
        {asking && (
          <div className="mt-3 rounded-lg border border-indigo-200 bg-indigo-50 p-3 text-indigo-950 dark:border-indigo-900 dark:bg-indigo-950/50 dark:text-indigo-100">
            <div className="mb-1 flex items-center gap-1.5 font-medium">
              <ShieldCheck size={15} /> FocusTrack uses a VPN that stays on your phone
            </div>
            <ul className="ml-4 list-disc space-y-1 text-xs">
              <li>
                <b>What it sees:</b> only the names of sites your phone looks up (like reddit.com), to answer &quot;no such
                site&quot; for blocked ones. Nothing you browse, type or download goes through it.
              </li>
              <li>
                <b>Where it goes:</b> nowhere. Other look-ups go to your network&apos;s usual DNS, as before; nothing is sent
                to FocusTrack or anyone else.
              </li>
              <li>Android shows a key icon while it runs. Only one VPN can run at a time.</li>
            </ul>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button variant="primary" onClick={() => set(true)}>
                I agree, turn it on
              </Button>
              <Button onClick={() => setAsking(false)}>Not now</Button>
            </div>
          </div>
        )}
      </div>
    </Card>
  );
}
