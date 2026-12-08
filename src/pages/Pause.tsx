import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { logged } from "../lib/logged";
import type { PauseRequest, UrgeSummary } from "../lib/types";
import { Button } from "../components/ui";

/** "7 of 12 urges let go this week", or nothing before the first urge. */
export function urgeLine(u: UrgeSummary | null): string | null {
  if (!u) return null;
  const total = u.blocked + u.resisted + u.opened;
  if (total === 0) return null;
  return `${u.resisted} of ${total} ${total === 1 ? "urge" : "urges"} let go this week`;
}

/** The answer goes to the backend, which closes the window. */
export const sendPauseAnswer = (open: boolean) => api.pauseAnswer(open);

/**
 * The pause window (#32): before a distracting app, a short breathing pause
 * and "Do you really want to?". "Not now" puts the app away; opening it
 * anyway lets it be for a while, once the pause has run.
 */
export default function Pause() {
  const [req, setReq] = useState<PauseRequest | null>(null);
  const [urges, setUrges] = useState<UrgeSummary | null>(null);
  const [left, setLeft] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.settings()
      .then((s) => {
        const dark = s.theme === "dark" || (s.theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
        document.documentElement.classList.toggle("dark", dark);
      })
      .catch(logged("Pause: theme"));
    api.pauseStatus()
      .then((r) => {
        setReq(r);
        if (r) setLeft(r.secs);
      })
      .catch(logged("Pause: status"));
    // This week as the Progress page counts it.
    api.progress()
      .then((p) => api.urges(p.thisWeek.from, p.thisWeek.to))
      .then(setUrges)
      .catch(logged("Pause: urges"));
  }, []);

  useEffect(() => {
    if (left === null || left <= 0) return;
    const t = setTimeout(() => setLeft(left - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);

  const answer = async (open: boolean) => {
    setBusy(true);
    try {
      await sendPauseAnswer(open);
    } catch {
      setBusy(false);
    }
  };

  return <PauseView req={req} urges={urges} left={left} busy={busy} onAnswer={answer} />;
}

export function PauseView({ req, urges, left, busy, onAnswer }: { req: PauseRequest | null; urges: UrgeSummary | null; left: number | null; busy: boolean; onAnswer: (open: boolean) => void }) {
  const name = req?.name ?? "this app";
  const ready = left !== null && left <= 0;
  const allowMins = req?.allowMins ?? 15;
  const line = urgeLine(urges) ?? (req && req.today > 0 ? `You've reached for a distraction ${req.today} time${req.today === 1 ? "" : "s"} today` : null);

  return (
    <div className="flex h-full select-none flex-col items-center justify-center gap-4 overflow-hidden rounded-2xl border border-line-strong bg-surface px-7 py-6 text-center text-ink">
      <p className="max-w-full truncate text-[13px] text-muted" title={name}>
        You&apos;re opening {name}
      </p>
      <div className="relative flex h-36 w-36 shrink-0 items-center justify-center">
        <div aria-hidden="true" className="ft-breathe absolute inset-0 rounded-full bg-focus/15" />
        <div aria-hidden="true" className="ft-breathe-inner absolute inset-5 rounded-full bg-focus-soft" />
        <p className="relative max-w-24 text-[13px] leading-snug text-focus-ink">{ready ? "Your call" : "Breathe in… and out"}</p>
      </div>
      <h1 className="font-display text-xl font-semibold">Do you really want to?</h1>
      {line && <p className="-mt-2 text-xs text-muted">{line}</p>}
      <div className="mt-1 flex w-full gap-2.5 [&>button]:h-10 [&>button]:flex-1 [&>button]:focus-visible:outline-2 [&>button]:focus-visible:outline-offset-2 [&>button]:focus-visible:outline-focus">
        <Button variant="primary" onClick={() => onAnswer(false)} disabled={busy} autoFocus>
          Not now
        </Button>
        <Button onClick={() => onAnswer(true)} disabled={!ready || busy} title={ready ? `Open ${name} for ${allowMins} min` : undefined}>
          {ready ? "Open anyway" : `Open anyway in ${left ?? ""} s`}
        </Button>
      </div>
      <p className="-mt-1 text-xs text-muted">Opening it lets it be for {allowMins} min.</p>
    </div>
  );
}
