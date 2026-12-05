import { useEffect, useRef, useState } from "react";
import { KeyRound, Link2Off, ShieldCheck } from "lucide-react";
import { api } from "../lib/api";
import { logged } from "../lib/logged";
import type { PairingStatus } from "../lib/types";
import { Button, cx } from "./ui";
import { browserLabel } from "./ExtensionStatus";

/**
 * Settings → Website tracking: pairing the browser extension (#16). Only paired
 * browsers can use FocusTrack's local connection, so other extensions and
 * programs on this computer can't read your usage or send fake activity.
 */
export function PairBrowsers() {
  const [st, setSt] = useState<PairingStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [justPaired, setJustPaired] = useState<string | null>(null);
  const count = useRef<number | null>(null);

  const load = async () => {
    try {
      const s = await api.pairingStatus();
      // A browser just paired while the code was showing.
      if (count.current !== null && s.browsers.length > count.current) {
        setJustPaired(browserLabel(s.browsers[s.browsers.length - 1].browser));
      }
      count.current = s.browsers.length;
      setSt(s);
    } catch (e) {
      setError(String(e));
    }
  };
  useEffect(() => {
    load();
  }, []);
  // While a code is showing, check every 2 s (for the countdown and the pairing).
  useEffect(() => {
    if (!st?.code) return;
    const t = setInterval(load, 2000);
    return () => clearInterval(t);
  }, [st?.code]);

  if (!st) return null;
  const mins = st.expiresInSecs ? Math.ceil(st.expiresInSecs / 60) : 0;
  return (
    <div className="border-t border-slate-100 py-3 text-sm dark:border-slate-800">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-xl">
          <div className="flex items-center gap-1.5 font-medium">
            <ShieldCheck size={15} className="text-emerald-500" /> Paired browsers
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            Each browser pairs once with a code. Only paired browsers can talk to FocusTrack, so other extensions and programs
            can&apos;t read your usage or send fake activity.
          </p>
        </div>
        {!st.code && (
          <Button
            onClick={async () => {
              setError(null);
              setJustPaired(null);
              try {
                setSt(await api.startPairing());
              } catch (e) {
                setError(String(e));
              }
            }}
          >
            <KeyRound size={15} /> Pair a browser
          </Button>
        )}
      </div>

      {st.code && (
        <div className="mt-3 rounded-lg border border-indigo-200 bg-indigo-50 p-3 text-indigo-950 dark:border-indigo-900 dark:bg-indigo-950/50 dark:text-indigo-100">
          <div className="text-xs">In the browser, click the FocusTrack extension and type this code:</div>
          <div className="my-1 font-mono text-3xl font-semibold tracking-[0.3em]" aria-label="Pairing code">
            {st.code}
          </div>
          <div className="text-xs opacity-80">
            Works once, for {mins} more minute{mins === 1 ? "" : "s"}.
          </div>
        </div>
      )}
      {justPaired && !st.code && (
        <p className="mt-2 text-xs text-emerald-700 dark:text-emerald-400">{justPaired} is paired.</p>
      )}
      {st.unpairedRecently && st.browsers.length === 0 && !st.code && (
        <p className="mt-2 text-xs text-amber-700 dark:text-amber-400">
          A browser extension tried to connect but isn&apos;t paired yet: choose Pair a browser.
        </p>
      )}
      {error && <p className="mt-2 text-xs text-rose-600">{error}</p>}

      {st.browsers.length > 0 && (
        <ul className="mt-2 divide-y divide-slate-100 dark:divide-slate-800/60">
          {st.browsers.map((b) => (
            <li key={b.id} className="flex items-center gap-2 py-1.5">
              <span className="min-w-0 flex-1">
                {browserLabel(b.browser)} <span className="text-xs text-slate-500">· paired {b.paired}</span>
              </span>
              <button
                onClick={async () => {
                  await api.unpairBrowser(b.id).catch((e) => setError(String(e)));
                  setJustPaired(null);
                  count.current = null;
                  load();
                }}
                className={cx("flex items-center gap-1 rounded px-2 py-1 text-xs text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950")}
                aria-label={`Remove ${browserLabel(b.browser)}`}
              >
                <Link2Off size={13} /> Remove
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Websites page: an extension tried to connect without pairing. */
export function UnpairedNotice() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    api
      .pairingStatus()
      .then((s) => setShow(s.unpairedRecently && !s.code))
      .catch(logged("Pairing: status"));
  }, []);
  if (!show) return null;
  return (
    <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100">
      <KeyRound size={16} className="shrink-0" />
      <span className="min-w-0 flex-1">
        Your browser&apos;s FocusTrack extension needs pairing (once) before it can track and block websites.
      </span>
      <Button onClick={() => window.dispatchEvent(new CustomEvent("ft-navigate", { detail: "settings" }))}>Pair it</Button>
    </div>
  );
}
