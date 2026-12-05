import { useState } from "react";
import { Ban, Brain, CheckCircle2, Coffee, Lock, Pause, Play, Square } from "lucide-react";
import { api } from "../../lib/api";
import { useNow } from "../../lib/hooks";
import { clock, countdown, tsMs } from "../../lib/format";
import { music } from "../../lib/music";
import type { FocusStatus } from "../../lib/types";
import { Button, Empty, ErrorNote } from "../ui";
import { BlockList } from "./BlockList";

function Ring({ pct, phase }: { pct: number; phase: FocusStatus["phase"] }) {
  const r = 88;
  const c = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 200 200" className="h-52 w-52 -rotate-90" aria-hidden>
      <circle cx="100" cy="100" r={r} fill="none" strokeWidth="10" className="stroke-slate-100 dark:stroke-slate-800" />
      <circle
        cx="100"
        cy="100"
        r={r}
        fill="none"
        strokeWidth="10"
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - pct)}
        className={phase === "focus" ? "stroke-indigo-500" : "stroke-emerald-500"}
        style={{ transition: "stroke-dashoffset 1s linear" }}
      />
    </svg>
  );
}

export function ActiveSession({ f, stopPhrase, onChange }: { f: FocusStatus; stopPhrase: string; onChange: () => void }) {
  const now = useNow(1000);
  const left = f.paused ? f.remainingSecs : Math.max(0, (tsMs(f.endsAt) - now) / 1000);
  const pct = f.totalSecs ? 1 - left / f.totalSecs : 0;
  const togglePause = async () => {
    setError(null);
    try {
      await (f.paused ? api.unpauseFocus() : api.pauseFocus());
      onChange();
    } catch (e) {
      setError(String(e));
    }
  };
  const [ending, setEnding] = useState(false);
  const [phrase, setPhrase] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [requestedAt, setRequestedAt] = useState<number | null>(f.stopWaitSecs != null ? Date.now() - (60 - f.stopWaitSecs) * 1000 : null);
  const waitLeft = requestedAt ? Math.max(0, 60 - Math.floor((now - requestedAt) / 1000)) : null;

  const stop = async () => {
    setError(null);
    try {
      await api.stopFocus(phrase);
      music.stop();
      onChange();
    } catch (e) {
      setError(String(e));
    }
  };

  const beginEnd = async () => {
    setEnding(true);
    if (f.endEarly === "allow") return stop();
    if (f.endEarly === "strict" && requestedAt === null) {
      await api.requestStopFocus();
      setRequestedAt(Date.now());
    }
  };

  const Icon = f.phase === "focus" ? (f.mode === "study" ? Brain : Brain) : Coffee;
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[auto_1fr]">
      <div className="flex flex-col items-center">
        <div className="relative">
          <Ring pct={pct} phase={f.phase} />
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="mb-1 flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-slate-500">
              <Icon size={13} />
              {f.paused ? "Paused" : f.phase === "focus" ? (f.mode === "study" ? "Studying" : "Focus") : "Break"}
            </span>
            <span className="tabular text-4xl font-semibold">{countdown(left)}</span>
            {f.rounds > 1 && <span className="mt-1 text-xs text-slate-500">Round {f.round} of {f.rounds}</span>}
          </div>
        </div>
        <div className="mt-3 text-center">
          <div className="font-medium">{f.subject || f.label}</div>
          {f.plan.taskTitle && <div className="text-sm text-slate-600 dark:text-slate-300">{f.plan.taskTitle}</div>}
          {f.goalText && <div className="text-sm text-slate-600 dark:text-slate-300">Goal: {f.goalText}</div>}
          <div className="text-xs text-slate-500">
            {f.paused ? (f.blocking ? "Not counting. Blocking stays on." : "Not counting.") : `Session ends at ${clock(f.planEndsAt)}`}
          </div>
          {f.run && (
            <div className="mt-1 text-xs text-indigo-600 dark:text-indigo-400">
              {f.run.joined ? `Started on ${f.run.origin}` : f.run.devices.includes("*") ? "Running on all your devices" : `Running on ${f.run.devices.length + 1} devices`}
              {" · ending it here ends it everywhere"}
            </div>
          )}
        </div>

        <div className="mt-4 w-full max-w-xs">
          {!ending ? (
            <div className="flex flex-wrap justify-center gap-2">
              <ErrorNote error={error} />
              {(f.paused || f.canPause) && (
                <Button variant={f.paused ? "primary" : "secondary"} onClick={togglePause}>
                  {f.paused ? <Play size={14} /> : <Pause size={14} />} {f.paused ? "Resume" : "Pause"}
                </Button>
              )}
              <Button variant="secondary" onClick={beginEnd}>
                <Square size={14} /> End early
              </Button>
            </div>
          ) : (
            <div className="rounded-lg border border-slate-200 p-3 text-sm dark:border-slate-700">
              <ErrorNote error={error} />
              {f.endEarly === "strict" && waitLeft !== null && waitLeft > 0 ? (
                <p className="text-slate-600 dark:text-slate-300">
                  <Lock size={13} className="mr-1 inline" /> Take a breath. You can end this session in <b className="tabular">{waitLeft}s</b>.
                </p>
              ) : (
                <>
                  <p className="mb-2 text-slate-600 dark:text-slate-300">
                    Type <b>{stopPhrase}</b> to end now. Unfinished sessions are saved as ended early.
                  </p>
                  <input value={phrase} onChange={(e) => setPhrase(e.target.value)} className="mb-2 w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 dark:border-slate-700 dark:bg-slate-900" aria-label="Confirmation phrase" autoFocus />
                  <div className="flex gap-2">
                    <Button variant="danger" onClick={stop} disabled={phrase.trim().toLowerCase() !== stopPhrase.toLowerCase()}>
                      End session
                    </Button>
                    <Button onClick={() => setEnding(false)}>Keep going</Button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      <div>
        <div className="mb-2 flex items-center gap-2 text-sm font-medium">
          {f.blocking ? <Ban size={15} className="text-rose-500" /> : <CheckCircle2 size={15} className="text-emerald-500" />}
          {f.blocking ? `${f.profileName} is on — blocked until ${clock(f.planEndsAt)}` : f.preview ? "Blocked items are open during this break" : "Nothing is blocked in this session"}
        </div>
        {f.preview ? <BlockList preview={f.preview} /> : <Empty>Pick a blocking profile next time to keep distractions away.</Empty>}
        <p className="mt-3 text-xs text-slate-500">Blocked apps are asked to close (so you can save), then closed. Everything opens again automatically when the session ends.</p>
      </div>
    </div>
  );
}

// ---------------------------------------------------------- profile editor
