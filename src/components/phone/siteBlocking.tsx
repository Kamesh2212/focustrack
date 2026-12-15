import { useState } from "react";
import { api } from "../../lib/api";
import { logged } from "../../lib/logged";
import { usePlatform } from "../../lib/platform";
import { usePhraseGate } from "../PhraseConfirm";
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
  const gate = usePhraseGate();
  const set = async (on: boolean) => {
    setError(null);
    setAsking(false);
    gate.cancel();
    const change = async (phrase?: string) => {
      // Turning it off would open used-up limits (the switch is Android's, so Rust is asked first).
      if (!on) await api.checkLimitLock(phrase);
      await api.setPhoneSiteBlocking(on);
    };
    await gate.run(change, load, (message) => {
      setError(message);
      load();
    });
  };
  return { phone, s, asking, error, prompt: gate.prompt, set, ask: () => setAsking(true), cancel: () => setAsking(false) };
}

/** Under the website blocking heading: what went wrong, and the disclosure. */
export function SiteBlockingDetails({ v }: { v: ReturnType<typeof useSiteBlocking> }) {
  const { asking, error, prompt, set, cancel } = v;
  return (
    <>
      {error && <p className="mt-2 text-xs text-distraction-ink">{error}</p>}
      {prompt}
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
