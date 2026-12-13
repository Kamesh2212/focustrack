import { useState } from "react";
import { api } from "../../lib/api";
import { logged } from "../../lib/logged";
import { usePlatform } from "../../lib/platform";
import { Button, Card } from "../ui";
import { Disclosure } from "./Disclosure";
import { useOnReturn } from "./useOnReturn";

/**
 * Phones: block websites in every browser and app (#84). A VPN that carries
 * only DNS lookups answers "no such site" for blocked sites; nothing else goes
 * through it. `ask` explains that before `set(true)` reaches Android's VPN dialog.
 */
export function useSiteBlocking() {
  const phone = usePlatform() === "android";
  const [s, setS] = useState<{ enabled: boolean; running: boolean } | null>(null);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = () => api.phoneSiteBlocking().then(setS).catch(logged("Phone: site blocking"));
  useOnReturn(phone, load);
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
  return { phone, s, asking, error, set, ask: () => setAsking(true), cancel: () => setAsking(false) };
}

/** Under the website blocking heading: what went wrong, and the disclosure. */
export function SiteBlockingDetails({ v }: { v: ReturnType<typeof useSiteBlocking> }) {
  const { asking, error, set, cancel } = v;
  return (
    <>
      {error && <p className="mt-2 text-xs text-distraction-ink">{error}</p>}
      {asking && (
        <Disclosure title="FocusTrack uses a VPN that stays on your phone" agree="I agree, turn it on" onAgree={() => set(true)} onCancel={cancel}>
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
        </Disclosure>
      )}
    </>
  );
}

/** Settings card on phones. */
export function PhoneSitesCard() {
  const v = useSiteBlocking();
  const { phone, s, asking, set, ask } = v;
  if (!phone || !s) return null;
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
          {!asking && <Button onClick={() => (s.enabled ? set(false) : ask())}>{s.enabled ? "Turn off" : "Turn on"}</Button>}
        </div>
        <SiteBlockingDetails v={v} />
      </div>
    </Card>
  );
}
