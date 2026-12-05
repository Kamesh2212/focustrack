import { useEffect, useState } from "react";
import { Wind } from "lucide-react";
import { api } from "../lib/api";
import { logged } from "../lib/logged";
import type { PauseRequest } from "../lib/types";
import { Button } from "../components/ui";

/**
 * The pause window (#32): before a distracting app, a short breathing pause
 * and "Do you really want to open it?". "Not now" puts the app away; opening
 * it anyway lets it be for a while.
 */
export default function Pause() {
  const [req, setReq] = useState<PauseRequest | null>(null);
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
  }, []);

  useEffect(() => {
    if (left === null || left <= 0) return;
    const t = setTimeout(() => setLeft(left - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);

  const answer = async (open: boolean) => {
    setBusy(true);
    try {
      await api.pauseAnswer(open);
    } catch {
      setBusy(false);
    }
  };

  const name = req?.name ?? "this app";
  const ready = left !== null && left <= 0;
  return (
    <div className="flex h-full select-none flex-col items-center justify-center gap-4 rounded-xl border border-slate-200 bg-white p-6 text-center dark:border-slate-800 dark:bg-slate-900">
      <div className="relative flex h-28 w-28 items-center justify-center" aria-hidden="true">
        <div className="ft-breathe absolute inset-0 rounded-full bg-indigo-500/20" />
        <div className="ft-breathe-inner absolute inset-5 rounded-full bg-indigo-500/30" />
        <Wind size={28} className="relative text-indigo-500" />
      </div>
      <p className="text-xs uppercase tracking-widest text-slate-500">{ready ? "Your call" : "Breathe in… and out"}</p>
      <h1 className="text-lg font-semibold">Do you really want to open {name}?</h1>
      {req && req.today > 0 && (
        <p className="text-sm text-slate-500">
          You&apos;ve reached for a distraction {req.today} time{req.today === 1 ? "" : "s"} today.
        </p>
      )}
      <div className="mt-2 flex w-full flex-col gap-2 [&>button]:justify-center">
        <Button variant="primary" onClick={() => answer(false)} disabled={busy}>
          Not now
        </Button>
        <Button onClick={() => answer(true)} disabled={!ready || busy}>
          {ready ? `Open ${name} for ${req?.allowMins ?? 15} min` : `You can open it in ${left ?? ""} s`}
        </Button>
      </div>
    </div>
  );
}
