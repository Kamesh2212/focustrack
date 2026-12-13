import { useState } from "react";
import { Minimize2, Pause, Play } from "lucide-react";
import { api } from "../../lib/api";
import { clock, countdown } from "../../lib/format";
import { usePhoneLayout } from "../../lib/nav";
import { roundStrip } from "../../lib/session";
import type { EndEarly, FocusStatus } from "../../lib/types";
import { ErrorNote, cx } from "../ui";
import { EndControls, HeroButton } from "./EndControls";
import { phaseName, useLeft } from "./running";

/** What ending early takes, under the buttons. */
function ruleText(rule: EndEarly, phrase: string): string {
  if (rule === "allow") return "This session can end any time.";
  const ask = `Ending early asks you to type “${phrase}”`;
  return rule === "strict" ? `${ask}, after a minute's wait.` : `${ask}.`;
}

type Props = { f: FocusStatus; stopPhrase: string; onChange: () => void };

/** The desktop hero: the clock with its controls under it. */
export function TimerHero(props: Props) {
  return (
    <section aria-label="Timer" className="flex min-w-0 flex-col items-center gap-6 py-2 lg:col-span-8 lg:py-6">
      <TimerFace f={props.f} />
      <TimerControls {...props} />
    </section>
  );
}

/** What is running and how long is left. */
export function TimerFace({ f }: { f: FocusStatus }) {
  const left = useLeft(f);
  const phone = usePhoneLayout();
  const done = f.totalSecs ? 1 - left / f.totalSecs : 0;
  const meta = [...new Set([f.subject, f.plan.taskTitle ?? f.label].filter(Boolean))].join(" · ");
  return (
    <>
      <div className="flex flex-wrap items-center justify-center gap-2">
        <span className={cx("rounded-full px-3 py-1.5 text-xs font-semibold", f.phase === "break" && !f.paused ? "bg-ok-soft text-ok-ink" : "bg-focus-soft text-focus-ink")}>{phaseName(f)}</span>
        <span className="text-[13px] text-muted">{meta}</span>
      </div>

      <div className={cx("relative aspect-square w-full", phone ? "max-w-[260px]" : "max-w-[400px]")}>
        <Ring done={done} brk={f.phase === "break"} />
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5">
          <span role="timer" aria-label={`${countdown(left)} left`} className={cx("tabular font-display font-medium tracking-tight", phone ? "text-[56px]" : "text-6xl sm:text-[88px]")}>
            {countdown(left)}
          </span>
          <span className={cx("px-6 text-center text-muted", phone ? "text-[13px]" : "text-sm")}>{subLine(f)}</span>
        </div>
      </div>

      <div className="flex w-full max-w-[400px] gap-1.5" aria-hidden="true">
        {roundStrip(f.plan, f.phase, f.round, done).map((b, i) => (
          <span key={i} style={{ flex: b.mins }} className={cx("relative h-1.5 overflow-hidden rounded-sm", b.kind === "focus" ? "bg-line" : "bg-line-strong/60")}>
            <span style={{ width: `${b.done * 100}%` }} className={cx("absolute inset-y-0 left-0", b.kind === "focus" ? "bg-focus" : "bg-line-strong")} />
          </span>
        ))}
      </div>

      {f.goalText && <p className="text-[13px] text-muted">Goal: {f.goalText}</p>}
      {f.run && (
        <p className="text-xs text-focus-ink">
          {f.run.joined ? `Started on ${f.run.origin}` : "Running on several devices"} · ending it here ends it everywhere
        </p>
      )}
    </>
  );
}

/** Pause, mini timer and ending early, with what the rule takes. */
export function TimerControls({ f, stopPhrase, onChange }: Props) {
  const phone = usePhoneLayout();
  const [error, setError] = useState<string | null>(null);
  const run = (action: () => Promise<unknown>) => async () => {
    setError(null);
    try {
      await action();
      onChange();
    } catch (e) {
      setError(String(e));
    }
  };
  return (
    <>
      <ErrorNote error={error} />
      <EndControls f={f} stopPhrase={stopPhrase} onChange={onChange} onError={setError}>
        {(f.paused || f.canPause) && (
          <HeroButton wide={phone} onClick={run(() => (f.paused ? api.unpauseFocus() : api.pauseFocus()))}>
            {f.paused ? <Play size={16} /> : <Pause size={16} />} {f.paused ? "Resume" : "Pause"}
          </HeroButton>
        )}
        {!phone && (
          <HeroButton onClick={run(() => api.showMiniTimer())}>
            <Minimize2 size={16} /> Shrink to mini timer
          </HeroButton>
        )}
      </EndControls>
      <p className="-mt-2 text-center text-xs text-muted">{ruleText(f.endEarly, stopPhrase)}</p>
    </>
  );
}

function subLine(f: FocusStatus): string {
  const rounds = f.rounds > 1 ? `Round ${f.round} of ${f.rounds} · ` : "";
  if (f.paused) return `${rounds}not counting${f.blocking ? ", blocking stays on" : ""}`;
  if (f.phase === "break") return `Break · round ${f.round + 1} starts at ${clock(f.endsAt)}`;
  if (f.round < f.rounds && f.plan.breakMins > 0) return `${rounds}break at ${clock(f.endsAt)}`;
  return `${rounds}ends at ${clock(f.planEndsAt)}`;
}

function Ring({ done, brk }: { done: number; brk: boolean }) {
  const r = 184;
  const c = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 400 400" className="h-full w-full -rotate-90" aria-hidden="true">
      <circle cx="200" cy="200" r={r} fill="none" strokeWidth="4" className="stroke-line" />
      <circle
        cx="200"
        cy="200"
        r={r}
        fill="none"
        strokeWidth="4"
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - done)}
        className={brk ? "stroke-ok" : "stroke-focus"}
        style={{ transition: "stroke-dashoffset 1s linear" }}
      />
      <circle cx="200" cy="200" r="160" className="fill-sunken" />
    </svg>
  );
}
