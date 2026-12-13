import { useState } from "react";
import { ShieldAlert } from "lucide-react";
import { api } from "../../lib/api";
import { logged } from "../../lib/logged";
import { usePlatform } from "../../lib/platform";
import { Button, Card } from "../ui";
import { Disclosure } from "./Disclosure";
import { useOnReturn } from "./useOnReturn";

/**
 * Phones: app blocking (#69) uses an Android accessibility service. Google Play
 * requires a clear explanation and the user's agreement before sending them
 * to turn it on, so `ask` shows the disclosure and only `agree` opens settings.
 */
export function useAppBlocking() {
  const phone = usePlatform() === "android";
  const [st, setSt] = useState<{ enabled: boolean; running: boolean; canRepair: boolean; xiaomi: boolean } | null>(null);
  const [repairing, setRepairing] = useState(false);
  const [asking, setAsking] = useState(false);
  // Sent to the settings once and it's still off: the switch was probably greyed out (#84).
  const [tried, setTried] = useState(false);

  useOnReturn(phone, () => {
    api
      .phoneBlockingStatus()
      .then((v) => {
        setSt(v);
        // Blocking is on: the "focus is on" notification needs Android's permission.
        if (v.enabled) api.ensurePhoneNotifications().catch(logged("Phone: notifications"));
      })
      .catch(() => setSt(null));
  });

  const open = () => {
    api.openPhoneBlocking().catch(logged("Phone: open blocking"));
  };
  return {
    phone,
    st,
    on: st?.enabled ?? null,
    // Switched on but not running: Android stopped it (it does when it kills FocusTrack).
    stopped: !!st?.enabled && !st.running,
    repairing,
    asking,
    tried,
    open,
    ask: () => setAsking(true),
    cancel: () => setAsking(false),
    agree: () => {
      setAsking(false);
      setTried(true);
      open();
    },
    repair: async () => {
      setRepairing(true);
      await api.repairPhoneBlocking().catch(() => false);
      setRepairing(false);
      api.phoneBlockingStatus().then(setSt).catch(logged("Phone: blocking status"));
    },
  };
}

/** How to stop Xiaomi phones from switching the blocker off. */
export function XiaomiSteps() {
  return (
    <>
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
    </>
  );
}

/** Under the app blocking heading: a stopped blocker, help, and the disclosure. */
export function AppBlockingDetails({ b, xiaomiTips = true }: { b: ReturnType<typeof useAppBlocking>; xiaomiTips?: boolean }) {
  const { st, on, stopped, repairing, asking, tried, open, agree, cancel, repair } = b;
  return (
    <>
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
              onClick={st?.canRepair ? repair : open}
            >
              {st?.canRepair ? (repairing ? "Restarting…" : "Restart it") : "Open settings"}
            </Button>
          </div>
        </div>
      )}
      {xiaomiTips && on && st?.xiaomi && (
        <div className="mt-3 rounded-lg border border-slate-200 p-3 text-xs text-slate-600 dark:border-slate-700 dark:text-slate-300">
          <div className="mb-1 font-medium text-slate-800 dark:text-slate-100">Keep it running on Xiaomi</div>
          <XiaomiSteps />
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
        <Disclosure title="FocusTrack uses Android's Accessibility service" agree="I agree, open settings" onAgree={agree} onCancel={cancel}>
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
        </Disclosure>
      )}
    </>
  );
}

/** Settings card on phones. */
export function PhoneBlockingCard() {
  const b = useAppBlocking();
  const { phone, on, stopped, asking, open, ask } = b;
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
            <Button onClick={on ? open : ask}>{on ? "Manage" : "Turn on"}</Button>
          )}
        </div>
        <AppBlockingDetails b={b} />
      </div>
    </Card>
  );
}
