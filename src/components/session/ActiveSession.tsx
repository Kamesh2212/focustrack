import { useState } from "react";
import { Lock, Minimize2, Pause, Play, Timer } from "lucide-react";
import { api } from "../../lib/api";
import { useLoad, useNow } from "../../lib/hooks";
import { clock, countdown, dayLabel, tsMs } from "../../lib/format";
import { music } from "../../lib/music";
import { openPage } from "../../lib/nav";
import { isPhone, usePlatform } from "../../lib/platform";
import { roundStrip } from "../../lib/session";
import type { EndEarly, FocusStatus } from "../../lib/types";
import { Banner, Card, ErrorNote, FIELD, cx } from "../ui";
import { MusicPlayer } from "../FocusMusic";
import { SessionNote } from "../NotesPanel";
import { BlockList } from "./BlockList";

/** Seconds left in the current phase. */
function useLeft(f: FocusStatus): number {
  const now = useNow(1000);
  return f.paused ? f.remainingSecs : Math.max(0, (tsMs(f.endsAt) - now) / 1000);
}

/** The running session, as the hero of Today (#114). */
export function ActiveSession({ f, stopPhrase, onChange }: { f: FocusStatus; stopPhrase: string; onChange: () => void }) {
  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      <TimerHero f={f} stopPhrase={stopPhrase} onChange={onChange} />
      <aside aria-label="During this session" className="flex min-w-0 flex-col gap-4 lg:col-span-4">
        <HeldBack f={f} />
        {f.run && <RunningOn f={f} />}
        <Card title="Notes" action={<span className="text-xs text-muted">{notebookOf(f)}</span>}>
          <SessionNote notebook={notebookOf(f)} title={`${f.label} · ${dayLabel(f.startedAt.slice(0, 10))}`} sessionKey={f.startedAt} />
        </Card>
        <Card>
          <MusicPlayer />
        </Card>
      </aside>
    </div>
  );
}

/** Elsewhere than Today: a line that leads to the running session. */
export function RunningBanner({ f }: { f: FocusStatus }) {
  const left = useLeft(f);
  return (
    <Banner icon={Timer} onClick={() => openPage("dashboard")} label={`${phaseName(f)}: ${countdown(left)} left. Open it on Today.`}>
      <span className="flex-1">
        <b>{phaseName(f)}</b> · {f.subject || f.label} · <span className="tabular">{countdown(left)}</span> left
      </span>
      <span className="text-xs font-semibold">Open on Today</span>
    </Banner>
  );
}

const notebookOf = (f: FocusStatus) => f.subject || "Quick notes";

function phaseName(f: FocusStatus): string {
  if (f.paused) return "Paused";
  if (f.phase === "break") return "Break";
  return f.mode === "study" ? "Studying" : "Focusing";
}

/** What ending early takes, under the buttons. */
function ruleText(rule: EndEarly, phrase: string): string {
  if (rule === "allow") return "This session can end any time.";
  const ask = `Ending early asks you to type “${phrase}”`;
  return rule === "strict" ? `${ask}, after a minute's wait.` : `${ask}.`;
}

function TimerHero({ f, stopPhrase, onChange }: { f: FocusStatus; stopPhrase: string; onChange: () => void }) {
  const left = useLeft(f);
  const phone = isPhone(usePlatform());
  const [error, setError] = useState<string | null>(null);
  const done = f.totalSecs ? 1 - left / f.totalSecs : 0;
  const meta = [...new Set([f.subject, f.plan.taskTitle ?? f.label].filter(Boolean))].join(" · ");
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
    <section aria-label="Timer" className="flex min-w-0 flex-col items-center gap-6 py-2 lg:col-span-8 lg:py-6">
      <div className="flex flex-wrap items-center justify-center gap-2">
        <span className={cx("rounded-full px-3 py-1.5 text-xs font-semibold", f.phase === "break" && !f.paused ? "bg-ok-soft text-ok-ink" : "bg-focus-soft text-focus-ink")}>{phaseName(f)}</span>
        <span className="text-[13px] text-muted">{meta}</span>
      </div>

      <div className="relative aspect-square w-full max-w-[400px]">
        <Ring done={done} brk={f.phase === "break"} />
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5">
          <span role="timer" aria-label={`${countdown(left)} left`} className="tabular font-display text-6xl font-medium tracking-tight sm:text-[88px]">
            {countdown(left)}
          </span>
          <span className="px-6 text-center text-sm text-muted">{subLine(f)}</span>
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

      <ErrorNote error={error} />
      <EndControls f={f} stopPhrase={stopPhrase} onChange={onChange} onError={setError}>
        {(f.paused || f.canPause) && (
          <HeroButton onClick={run(() => (f.paused ? api.unpauseFocus() : api.pauseFocus()))}>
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
    </section>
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

function HeroButton({ children, onClick, tone, disabled }: { children: React.ReactNode; onClick: () => void; tone?: "end"; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cx(
        "inline-flex h-11 items-center justify-center gap-2 rounded-[14px] border px-[18px] text-sm font-medium transition-colors disabled:opacity-50",
        tone === "end" ? "border-distraction/40 bg-distraction-soft text-distraction-ink hover:brightness-110" : "border-line-strong hover:bg-sunken",
      )}
    >
      {children}
    </button>
  );
}

/** Pause and mini timer, then End early, which follows the profile's rule. */
function EndControls({
  f,
  stopPhrase,
  onChange,
  onError,
  children,
}: {
  f: FocusStatus;
  stopPhrase: string;
  onChange: () => void;
  onError: (e: string | null) => void;
  children: React.ReactNode;
}) {
  const now = useNow(1000);
  const [ending, setEnding] = useState(false);
  const [phrase, setPhrase] = useState("");
  const [requestedAt, setRequestedAt] = useState<number | null>(f.stopWaitSecs != null ? Date.now() - (60 - f.stopWaitSecs) * 1000 : null);
  const waitLeft = requestedAt ? Math.max(0, 60 - Math.floor((now - requestedAt) / 1000)) : null;

  const stop = async () => {
    onError(null);
    try {
      await api.stopFocus(phrase);
      music.stop();
      onChange();
    } catch (e) {
      onError(String(e));
    }
  };
  const begin = async () => {
    if (f.endEarly === "allow") return stop();
    setEnding(true);
    if (f.endEarly === "strict" && requestedAt === null) {
      try {
        await api.requestStopFocus();
        setRequestedAt(Date.now());
      } catch (e) {
        onError(String(e));
      }
    }
  };

  if (!ending) {
    return (
      <div className="flex flex-wrap justify-center gap-2.5">
        {children}
        <HeroButton tone="end" onClick={begin}>
          End early…
        </HeroButton>
      </div>
    );
  }
  return (
    <div role="group" aria-label="End early" className="w-full max-w-sm rounded-2xl border border-line-strong p-4 text-sm">
      {f.endEarly === "strict" && waitLeft !== null && waitLeft > 0 ? (
        <p className="text-muted">
          <Lock size={13} className="mr-1 inline" aria-hidden /> Take a breath. You can end this session in <b className="tabular text-ink">{waitLeft}s</b>.
        </p>
      ) : (
        <>
          <label className="mb-2 block text-muted">
            Type <b className="text-ink">{stopPhrase}</b> to end now. Unfinished sessions are saved as ended early.
            <input value={phrase} onChange={(e) => setPhrase(e.target.value)} className={cx(FIELD, "mt-2 w-full")} autoFocus />
          </label>
          <div className="flex gap-2">
            <HeroButton tone="end" onClick={stop} disabled={phrase.trim().toLowerCase() !== stopPhrase.toLowerCase()}>
              End session
            </HeroButton>
            <HeroButton onClick={() => setEnding(false)}>Keep going</HeroButton>
          </div>
        </>
      )}
      {f.endEarly === "strict" && waitLeft !== null && waitLeft > 0 && (
        <button type="button" onClick={() => setEnding(false)} className="mt-2 text-xs text-focus-ink hover:underline">
          Keep going
        </button>
      )}
    </div>
  );
}

function HeldBack({ f }: { f: FocusStatus }) {
  const p = f.preview;
  const count = p ? (p.mode === "allow_only" ? p.allowedApps.length + p.allowedSites.length : p.blockedApps.length + p.blockedSites.length) : 0;
  const note = !p
    ? "Nothing is blocked in this session."
    : !f.blocking
      ? "Open during this break."
      : f.paused
        ? "Pausing keeps them blocked too."
        : `Blocked until ${clock(f.planEndsAt)}.`;
  return (
    <Card title="Held back" action={f.profileName && <span className="text-xs text-muted">{f.profileName}</span>}>
      <div className="flex items-center gap-5">
        {p && (
          <div>
            <p className="font-display text-[26px] font-semibold">{count}</p>
            <p className="text-xs text-muted">{p.mode === "allow_only" ? "allowed" : "apps and sites"}</p>
          </div>
        )}
        <p className="text-xs leading-relaxed text-muted">{note}</p>
      </div>
      {p && (
        <div className="mt-3.5">
          <BlockList preview={p} />
        </div>
      )}
    </Card>
  );
}

/** The devices in a session started on several (#71). */
function RunningOn({ f }: { f: FocusStatus }) {
  const devices = useLoad(() => api.syncDevices(), [f.run?.id]);
  const ids = f.run?.devices ?? [];
  const all = ids.includes("*");
  const list = (devices.data ?? []).filter((d) => d.current || all || ids.includes(d.id));
  return (
    <Card title="Running on">
      <ul className="flex flex-col gap-3 text-[13px]">
        {list.map((d) => (
          <li key={d.id} className="flex items-center gap-3">
            <span className={cx("h-2 w-2 shrink-0 rounded-full", d.current || d.online ? "bg-ok" : "bg-distraction")} aria-hidden />
            <span className="flex-1">{d.name}</span>
            <span className="text-xs text-muted">{d.current ? "this device" : d.online ? "online" : "joins on next sync"}</span>
          </li>
        ))}
      </ul>
      {f.run?.joined && <p className="mt-3 text-xs text-muted">Started on {f.run.origin}.</p>}
    </Card>
  );
}
