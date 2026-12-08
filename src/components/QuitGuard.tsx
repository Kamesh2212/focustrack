import { useCallback, useEffect, useState, type ReactNode } from "react";
import { api, isTauri } from "../lib/api";
import { logged } from "../lib/logged";
import type { QuitGuardInfo } from "../lib/types";
import { Button } from "./ui";

/** What the guard's rule asks for, given where the user is in the deliberate step. */
export function quitState(guard: QuitGuardInfo, wait: number | null, phrase: string, busy: boolean) {
  const needsPhrase = guard.rule !== "allow";
  const waiting = guard.rule === "strict" && (wait === null || wait > 0);
  const phraseOk = phrase.trim().toLowerCase() === guard.phrase.toLowerCase();
  return { needsPhrase, waiting, canQuit: !waiting && (!needsPhrase || phraseOk) && !busy };
}

/** The one muted line under the title: what is blocking and what quitting does. */
export function quitLine(guard: QuitGuardInfo): ReactNode {
  if (guard.kind === "session")
    return (
      <>
        <b className="font-semibold text-ink">{guard.label}</b> is blocking distractions. Quitting ends it early and shows up
        under Interruptions.
      </>
    );
  if (guard.kind === "schedule")
    return (
      <>
        Your <b className="font-semibold text-ink">{guard.label}</b> schedule is blocking distractions. Quitting lifts it until
        FocusTrack runs again.
      </>
    );
  return (
    <>
      <b className="font-semibold text-ink">Focus first</b> is blocking distractions until you&apos;ve done your productive
      time. Quitting lifts it until FocusTrack runs again.
    </>
  );
}

/** Hides the main window to the tray (tracking and blocking keep running), then closes the dialog. */
export async function hideToTray(close: () => void) {
  if (isTauri) {
    try {
      const { getCurrentWindow } = await import("@tauri-apps/api/window");
      await getCurrentWindow().hide();
    } catch (e) {
      logged("Quit: hide")(e);
    }
  }
  close();
}

export interface QuitViewProps {
  guard: QuitGuardInfo;
  /** "Quit anyway…" was pressed: the rule's deliberate step shows. */
  revealed: boolean;
  wait: number | null;
  phrase: string;
  busy: boolean;
  error: string | null;
  onKeep: () => void;
  onHide: () => void;
  onReveal: () => void;
  onAsk: () => void;
  onPhrase: (v: string) => void;
  onQuit: () => void;
}

/** The quit dialog's card. Keep focusing and Hide to the tray always work. */
export function QuitView(p: QuitViewProps) {
  const { guard, wait, busy } = p;
  const allow = guard.rule === "allow";
  const { waiting, canQuit } = quitState(guard, wait, p.phrase, busy);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="ft-quit-title">
      <div className="w-full max-w-[380px] break-words rounded-[18px] border border-line bg-surface p-6 text-ink shadow-xl">
        <h2 id="ft-quit-title" className="font-display text-xl font-semibold">
          Quit FocusTrack?
        </h2>
        <p className="mt-2 text-[13px] leading-normal text-muted">{quitLine(guard)}</p>
        <div className="mt-4 flex flex-col gap-2">
          <Button variant="primary" size="lg" autoFocus onClick={p.onKeep}>
            Keep focusing
          </Button>
          <Button size="lg" onClick={p.onHide}>
            Hide to the tray
          </Button>
          {!p.revealed ? (
            <Button variant="danger" size="lg" disabled={busy} onClick={allow ? p.onQuit : p.onReveal}>
              {allow ? (busy ? "Quitting…" : "Quit anyway") : "Quit anyway…"}
            </Button>
          ) : (
            <div className="mt-1 flex flex-col gap-2 border-t border-line pt-3 text-[13px]">
              {waiting ? (
                wait === null ? (
                  <Button variant="danger" size="lg" onClick={p.onAsk}>
                    I want to quit
                  </Button>
                ) : (
                  <p className="text-muted" aria-live="polite">
                    Take a breath. You can quit in <b className="tabular font-semibold text-ink">{wait}s</b>.
                  </p>
                )
              ) : (
                <>
                  <label className="block">
                    <span className="mb-1 block text-muted">
                      Type <b className="font-semibold text-ink">{guard.phrase}</b> to quit
                    </span>
                    <input
                      value={p.phrase}
                      onChange={(e) => p.onPhrase(e.target.value)}
                      autoFocus
                      className="h-10 w-full rounded-xl border border-line-strong bg-sunken px-3 text-sm text-ink outline-none focus:border-focus"
                      aria-label="Confirmation phrase"
                    />
                  </label>
                  <Button variant="danger" size="lg" disabled={!canQuit} onClick={p.onQuit}>
                    {busy ? "Quitting…" : "Quit FocusTrack"}
                  </Button>
                </>
              )}
            </div>
          )}
        </div>
        {p.error && <p className="mt-3 text-[13px] text-distraction-ink">{p.error}</p>}
      </div>
    </div>
  );
}

/**
 * #10: quitting FocusTrack during a focus session or Focus first lifts all
 * blocking, so it takes a deliberate step (the session's own rule: confirm,
 * the stop phrase, or a minute's wait first) and is noted under Interruptions.
 * The tray's Quit opens this instead of quitting.
 */
export function QuitDialog() {
  const [guard, setGuard] = useState<QuitGuardInfo | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [phrase, setPhrase] = useState("");
  const [wait, setWait] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const open = useCallback(async () => {
    const g = await api.quitStatus().catch((e) => (logged("Quit: status")(e), null));
    setRevealed(false);
    setPhrase("");
    setError(null);
    setBusy(false);
    setWait(g?.waitSecs ?? null);
    setGuard(g);
  }, []);

  useEffect(() => {
    if (!isTauri) {
      // Browser preview: ?quit[=allow|confirm|strict] opens the dialog (see mock.ts).
      if (new URLSearchParams(window.location.search).has("quit")) void open();
      return;
    }
    let off: (() => void) | undefined;
    (async () => {
      const { listen } = await import("@tauri-apps/api/event");
      off = await listen("ft-quit-request", open);
    })();
    return () => off?.();
  }, [open]);

  // Strict sessions: the countdown after asking.
  useEffect(() => {
    if (wait === null || wait <= 0) return;
    const t = setTimeout(() => setWait((w) => (w === null ? null : Math.max(0, w - 1))), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  if (!guard) return null;
  const close = () => setGuard(null);
  const needsPhrase = guard.rule !== "allow";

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

  const ask = async () => {
    try {
      setWait(await api.requestQuit());
    } catch (e) {
      setError(String(e));
    }
  };

  return (
    <QuitView
      guard={guard}
      revealed={revealed}
      wait={wait}
      phrase={phrase}
      busy={busy}
      error={error}
      onKeep={close}
      onHide={() => void hideToTray(close)}
      onReveal={() => setRevealed(true)}
      onAsk={ask}
      onPhrase={setPhrase}
      onQuit={quit}
    />
  );
}
