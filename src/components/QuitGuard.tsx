import { useEffect, useState } from "react";
import { LogOut, PowerOff, ShieldAlert } from "lucide-react";
import { api, isTauri } from "../lib/api";
import { logged } from "../lib/logged";
import { useLoad } from "../lib/hooks";
import { clock, dayLabel } from "../lib/format";
import type { QuitGuardInfo } from "../lib/types";
import { Button, Card } from "./ui";

/**
 * #10: quitting FocusTrack during a focus session or Focus first lifts all
 * blocking, so it takes a deliberate step (the session's own rule: confirm,
 * the stop phrase, or a minute's wait first) and is noted in Focus Mode.
 * The tray's Quit opens this instead of quitting.
 */
export function QuitDialog() {
  const [guard, setGuard] = useState<QuitGuardInfo | null>(null);
  const [phrase, setPhrase] = useState("");
  const [wait, setWait] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isTauri) return;
    let off: (() => void) | undefined;
    (async () => {
      const { listen } = await import("@tauri-apps/api/event");
      off = await listen("ft-quit-request", async () => {
        const g = await api.quitStatus().catch((e) => (logged("Quit: status")(e), null));
        setPhrase("");
        setError(null);
        setWait(g?.waitSecs ?? null);
        setGuard(g);
      });
    })();
    return () => off?.();
  }, []);

  // Strict sessions: the countdown after asking.
  useEffect(() => {
    if (wait === null || wait <= 0) return;
    const t = setTimeout(() => setWait((w) => (w === null ? null : Math.max(0, w - 1))), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  if (!guard) return null;
  const needsPhrase = guard.rule !== "allow";
  const strict = guard.rule === "strict";
  const waiting = strict && (wait === null || wait > 0);
  const phraseOk = phrase.trim().toLowerCase() === guard.phrase.toLowerCase();
  const canQuit = !waiting && (!needsPhrase || phraseOk) && !busy;

  const quit = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.confirmQuit(needsPhrase ? phrase : null); // FocusTrack exits
    } catch (e) {
      setError(String(e));
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4" role="dialog" aria-modal="true" aria-label="Quit FocusTrack?">
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-700 dark:bg-slate-900">
        <div className="mb-2 flex items-center gap-2 text-lg font-semibold">
          <ShieldAlert size={20} className="text-amber-500" /> Quit FocusTrack?
        </div>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          {guard.kind === "session" ? (
            <>
              <b>{guard.label}</b> is blocking distracting apps and websites. Quitting lifts all blocking now and ends the
              session early.
            </>
          ) : guard.kind === "schedule" ? (
            <>
              Your <b>{guard.label}</b> schedule is blocking distracting apps and websites. Quitting lifts it until FocusTrack
              runs again.
            </>
          ) : (
            <>
              <b>Focus first</b> is blocking distracting apps and websites until you&apos;ve done your productive time. Quitting
              lifts it until FocusTrack runs again.
            </>
          )}{" "}
          It&apos;s noted under Focus.
        </p>
        {strict && waiting && (
          <div className="mt-3 rounded-lg bg-slate-50 p-3 text-sm dark:bg-slate-800/60">
            {wait === null ? (
              <Button
                onClick={async () => {
                  try {
                    setWait(await api.requestQuit());
                  } catch (e) {
                    setError(String(e));
                  }
                }}
              >
                <PowerOff size={15} /> I want to quit
              </Button>
            ) : (
              <span>
                Take a breath. You can quit in <b className="tabular">{wait}s</b>.
              </span>
            )}
          </div>
        )}
        {needsPhrase && !waiting && (
          <label className="mt-3 block text-sm">
            <span className="mb-1 block text-slate-500">
              Type <b>{guard.phrase}</b> to quit
            </span>
            <input
              value={phrase}
              onChange={(e) => setPhrase(e.target.value)}
              autoFocus
              className="w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 dark:border-slate-700 dark:bg-slate-900"
              aria-label="Confirmation phrase"
            />
          </label>
        )}
        {error && <p className="mt-2 text-sm text-rose-600">{error}</p>}
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <Button variant="primary" onClick={() => setGuard(null)}>
            Keep focusing
          </Button>
          <Button variant="danger" disabled={!canQuit} onClick={quit}>
            <LogOut size={15} /> {busy ? "Quitting…" : "Quit FocusTrack"}
          </Button>
        </div>
      </div>
    </div>
  );
}

/** Focus Mode: sessions interrupted by quitting or closing FocusTrack (last 30 days). */
export function InterruptionsCard() {
  const { data } = useLoad(() => api.focusEvents(), [], 60000);
  if (!data?.length) return null;
  return (
    <Card title="Interruptions" className="mt-4">
      <p className="mb-2 text-xs text-slate-500">
        Focus sessions cut short by quitting FocusTrack, or by FocusTrack being closed another way (Task Manager, a crash), in
        the last 30 days.
      </p>
      <ul className="divide-y divide-slate-100 text-sm dark:divide-slate-800/60">
        {data.map((e) => (
          <li key={e.at + e.kind} className="flex items-center gap-3 py-2">
            {e.kind === "quit" ? <LogOut size={15} className="text-amber-500" /> : <PowerOff size={15} className="text-rose-500" />}
            <span className="min-w-0 flex-1 truncate">
              {e.kind === "quit" ? "Quit FocusTrack during " : "FocusTrack was closed during "}
              <b>{e.label}</b>
            </span>
            <span className="tabular shrink-0 text-xs text-slate-500">
              {dayLabel(e.at.slice(0, 10))} {clock(e.at)}
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
