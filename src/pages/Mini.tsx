import { useEffect, useState, type ReactNode } from "react";
import { ArrowLeftRight, ExternalLink, Minus, Music, Pause, Play, Square } from "lucide-react";
import { api, isTauri } from "../lib/api";
import { logged } from "../lib/logged";
import { useLoad, useNow } from "../lib/hooks";
import { countdown, tsMs } from "../lib/format";
import type { Challenge, FocusStatus } from "../lib/types";
import { cx } from "../components/ui";
import { TIME_LOW_SECS, challengeSecsLeft } from "../components/Challenges";
import { FOCUS_RING } from "../components/insights/shared";

/** How often the pop-up asks the backend what's running. */
const POLL_MS = 3000;

export type View = "focus" | "challenge";

/** The timer on show: the chosen one while it runs, otherwise whichever runs. */
export function shownView(view: View, focusRunning: boolean, challengeRunning: boolean): View | null {
  if (view === "challenge" && challengeRunning) return "challenge";
  if (focusRunning) return "focus";
  return challengeRunning ? "challenge" : null;
}

/** What the focus view's buttons do. Ending keeps the profile's rule: only "allow" ends it here. */
export function focusActions(f: FocusStatus, reload: () => void) {
  return {
    togglePause: () => (f.paused ? api.unpauseFocus() : api.pauseFocus()).then(reload, reload),
    end: () => (f.endEarly === "allow" ? api.stopFocus("").then(reload, reload) : api.showMainWindow()),
  };
}

/** What the challenge view's buttons do. */
export function challengeActions(c: Challenge) {
  return {
    open: () => api.openUrl(c.url),
    accept: () => api.finishChallenge(c.id, "accepted"),
    giveUp: () => api.finishChallenge(c.id, "given_up"),
  };
}

/**
 * The small always-on-top timer that pops up during focus and study sessions
 * and LeetCode challenges. With both running it shows one at a time and
 * switches between them; the hidden one keeps running.
 */
export default function Mini() {
  const focus = useLoad(() => api.focus(), [], POLL_MS);
  const challenge = useLoad(() => api.runningChallenge(), [], POLL_MS);
  const f = focus.data?.active ?? null;
  const c = challenge.data ?? null;
  const [view, setView] = useState<View>("focus");

  // Follow the app's light/dark setting.
  useEffect(() => {
    api.settings().then((s) => {
      const dark = s.theme === "dark" || (s.theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
      document.documentElement.classList.toggle("dark", dark);
    }).catch(logged("Mini: theme"));
  }, []);

  // Show the timer that just started.
  const focusRunning = f !== null;
  useEffect(() => {
    if (c?.id) setView("challenge");
  }, [c?.id]);
  useEffect(() => {
    if (focusRunning) setView("focus");
  }, [focusRunning]);

  const shown = shownView(view, f !== null, c !== null);
  const onSwitch = f && c ? () => setView(shown === "focus" ? "challenge" : "focus") : undefined;

  if (shown === "challenge" && c) return <ChallengeView c={c} reload={challenge.reload} onSwitch={onSwitch} />;
  return <FocusView f={f} other={f ? c : null} reload={focus.reload} onSwitch={onSwitch} />;
}

/** A small icon-only button in the title bar. */
function IconButton({ label, title, onClick, children }: { label: string; title?: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={title ?? label}
      className={cx("inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-sunken hover:text-ink", FOCUS_RING)}
    >
      {children}
    </button>
  );
}

/** A button sized for the 320 x 200 window (the shared Button is taller and takes no width). */
function WinButton({ children, onClick, primary, quiet, pressed, title }: { children: ReactNode; onClick: () => void; primary?: boolean; quiet?: boolean; pressed?: boolean; title?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-pressed={pressed}
      className={cx(
        "inline-flex h-8 min-w-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border px-2.5 text-xs font-medium transition-colors",
        FOCUS_RING,
        quiet ? "flex-none border-transparent text-muted hover:bg-sunken hover:text-ink" : "flex-1",
        primary && "border-focus bg-focus font-semibold text-on-focus hover:brightness-110",
        !primary && !quiet && (pressed ? "border-focus-soft bg-focus-soft text-focus-ink" : "border-line-strong text-ink hover:bg-sunken"),
      )}
    >
      {children}
    </button>
  );
}

/** Window frame: a draggable title bar (title, switch, open the app, hide) above the body. */
function Shell({ title, onSwitch, children, gap = "gap-2.5" }: { title: string; onSwitch?: () => void; children: ReactNode; gap?: string }) {
  const hide = async () => {
    if (!isTauri) return;
    const { getCurrentWindow } = await import("@tauri-apps/api/window");
    await getCurrentWindow().hide();
  };
  return (
    <div className="flex h-screen select-none flex-col overflow-hidden rounded-2xl border border-line-strong bg-surface text-ink">
      <div data-tauri-drag-region className="flex h-8 shrink-0 cursor-move items-center gap-0.5 border-b border-line pl-3.5 pr-1.5 text-xs text-muted">
        <span data-tauri-drag-region className="mr-1 min-w-0 flex-1 truncate" title={title}>{title}</span>
        {onSwitch && (
          <IconButton label="Show the other timer" onClick={onSwitch}>
            <ArrowLeftRight size={13} aria-hidden="true" />
          </IconButton>
        )}
        <IconButton label="Open FocusTrack" onClick={() => isTauri && api.showMainWindow()}>
          <ExternalLink size={13} aria-hidden="true" />
        </IconButton>
        <IconButton label="Hide timer" title="Hide (the timer keeps going)" onClick={hide}>
          <Minus size={14} aria-hidden="true" />
        </IconButton>
      </div>
      <div data-tauri-drag-region className={cx("flex min-h-0 flex-1 flex-col justify-center px-3.5 py-2", gap)}>
        {children}
      </div>
    </div>
  );
}

/** The big time with a small caption beside it. Screen readers don't hear every tick. */
function Time({ text, label, low, children }: { text: string; label: string; low?: boolean; children?: ReactNode }) {
  return (
    <div className="flex min-w-0 items-end gap-2.5">
      <span
        role="timer"
        aria-live="off"
        aria-label={label}
        className={cx("font-display tabular shrink-0 text-[40px] font-medium leading-none tracking-tight", low && "text-distraction-ink")}
      >
        {text}
      </span>
      <div className="min-w-0 flex-1 pb-0.5 text-xs leading-4 text-muted">{children}</div>
    </div>
  );
}

function Progress({ pct, color }: { pct: number; color: string }) {
  return (
    <div className="h-1 shrink-0 overflow-hidden rounded-sm bg-line" aria-hidden="true">
      <div className={cx("h-full rounded-sm", color)} style={{ width: `${Math.round(Math.min(1, Math.max(0, pct)) * 100)}%`, transition: "width 1s linear" }} />
    </div>
  );
}

export function FocusView({ f, other, reload, onSwitch }: { f: FocusStatus | null; other?: Challenge | null; reload: () => void; onSwitch?: () => void }) {
  const now = useNow(1000);
  const [musicOn, setMusicOn] = useState(false);

  useEffect(() => {
    if (!isTauri) return;
    let off: (() => void) | undefined;
    (async () => {
      const { listen, emit } = await import("@tauri-apps/api/event");
      off = await listen<{ playing: string | null }>("ft-music-state", ({ payload }) => setMusicOn(!!payload.playing));
      await emit("ft-music", { action: "state" });
    })();
    return () => off?.();
  }, []);

  const toggleMusic = async () => {
    if (!isTauri) return setMusicOn(!musicOn);
    const { emit } = await import("@tauri-apps/api/event");
    await emit("ft-music", { action: "toggle" });
  };

  const left = f?.paused ? f.remainingSecs : f ? Math.max(0, (tsMs(f.endsAt) - now) / 1000) : 0;
  const pct = f && f.totalSecs ? 1 - left / f.totalSecs : 0;
  const blocked = f?.preview ? (f.preview.mode === "allow_only" ? "Only approved apps allowed" : `${f.preview.blockedApps.length} apps · ${f.preview.blockedSites.length} sites blocked`) : "Nothing blocked";
  const name = f ? f.subject || f.label : "No session running";
  const status = f?.paused ? "Paused" : f?.phase === "break" ? "Break" : null;
  const detail = f ? (f.plan.taskTitle ? f.plan.taskTitle : f.goalText ? `Goal: ${f.goalText}` : blocked) : null;
  const act = f ? focusActions(f, reload) : null;
  const otherText = other ? `Show the other timer: ${other.title} ${countdown(challengeSecsLeft(other, now))}` : null;

  return (
    <Shell title={status ? `${status} · ${name}` : name} onSwitch={onSwitch}>
      <Time text={f ? countdown(left) : "--:--"} label={f ? `Time left ${countdown(left)}` : "No timer"}>
        {f && f.rounds > 1 && <div>round {f.round} of {f.rounds}</div>}
        {detail && <div className="truncate" title={detail}>{detail}</div>}
      </Time>
      <Progress pct={pct} color={f?.phase === "break" ? "bg-ok" : "bg-focus"} />
      <div className="flex gap-2">
        {f && act && (f.paused || f.canPause) && (
          <WinButton onClick={act.togglePause}>
            {f.paused ? <Play size={12} aria-hidden="true" /> : <Pause size={12} aria-hidden="true" />} {f.paused ? "Resume" : "Pause"}
          </WinButton>
        )}
        {f && act && (
          <WinButton onClick={act.end} title={f.endEarly === "allow" ? "End the session" : "Ending this session takes a step in FocusTrack"}>
            <Square size={11} aria-hidden="true" /> End
          </WinButton>
        )}
        <WinButton onClick={toggleMusic} pressed={musicOn} title={musicOn ? "Stop the music" : "Play music"}>
          <Music size={12} aria-hidden="true" /> {musicOn ? "Music on" : "Music"}
        </WinButton>
      </div>
      {onSwitch && otherText && (
        <button
          type="button"
          onClick={onSwitch}
          title={otherText}
          className={cx("-mt-0.5 truncate rounded text-left text-xs text-muted transition-colors hover:text-ink", FOCUS_RING)}
        >
          {otherText}
        </button>
      )}
    </Shell>
  );
}

export function ChallengeView({ c, reload, onSwitch }: { c: Challenge; reload: () => void; onSwitch?: () => void }) {
  const now = useNow(1000);
  const [error, setError] = useState<string | null>(null);
  const total = c.limitMins * 60;
  const left = challengeSecsLeft(c, now);
  const low = left < TIME_LOW_SECS;
  const act = challengeActions(c);

  const run = async (action: () => Promise<unknown>) => {
    setError(null);
    try {
      await action();
      reload();
    } catch (e) {
      setError(String(e).replace(/^Error: /, ""));
    }
  };

  const level = c.difficulty ? c.difficulty[0].toUpperCase() + c.difficulty.slice(1) : "LeetCode";
  const detail = left === 0 ? "Time's up" : c.last ? `Last result: ${c.last}` : c.topics.join(", ");
  const helper = c.unlock
    ? `Solve it to open ${c.unlock.name}. The timer keeps going if you hide this window.`
    : "Press Accepted once LeetCode accepts your solution. The timer keeps going if you hide this window.";

  return (
    <Shell title={`Challenge · ${level}`} onSwitch={onSwitch} gap="gap-1.5">
      <p className="truncate text-[13px] font-medium" title={c.title}>{c.title}</p>
      <Time text={countdown(left)} label={`Time left ${countdown(left)} of ${c.limitMins} minutes`} low={low}>
        <div>of {c.limitMins}m</div>
        {detail && <div className="truncate" title={detail}>{detail}</div>}
      </Time>
      <Progress pct={total ? 1 - left / total : 0} color="bg-distraction" />
      <div className="flex gap-2">
        <WinButton onClick={() => run(act.open)} title="Open the problem on LeetCode">Open problem</WinButton>
        {!c.unlock && <WinButton primary onClick={() => run(act.accept)} title="LeetCode accepted my solution">Accepted</WinButton>}
        <WinButton quiet onClick={() => run(act.giveUp)}>Give up</WinButton>
      </div>
      {error ? (
        <p role="alert" className="line-clamp-2 text-[11px] leading-[14px] text-distraction-ink" title={error}>{error}</p>
      ) : (
        <p className="line-clamp-2 text-[11px] leading-[14px] text-muted">{helper}</p>
      )}
    </Shell>
  );
}
