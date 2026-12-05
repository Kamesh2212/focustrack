import { useEffect, useState, type ReactNode } from "react";
import { ArrowLeftRight, Brain, CheckCircle2, CodeXml, Coffee, ExternalLink, Flag, Music, Pause, Play, Square, X } from "lucide-react";
import { api, isTauri } from "../lib/api";
import { logged } from "../lib/logged";
import { useLoad, useNow } from "../lib/hooks";
import { countdown, tsMs } from "../lib/format";
import type { Challenge, FocusStatus } from "../lib/types";
import { cx } from "../components/ui";
import { DIFFICULTY, TIME_LOW_SECS, challengeSecsLeft } from "../components/Challenges";

/** How often the pop-up asks the backend what's running. */
const POLL_MS = 3000;

type View = "focus" | "challenge";

const chip = "inline-flex items-center gap-1.5 rounded-md bg-slate-100 px-2 py-1 text-xs dark:bg-slate-800";

/**
 * The small always-on-top timer that pops up during focus and study sessions
 * and LeetCode challenges. With both running, the header switches between them.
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

  const shown: View | null = view === "challenge" && c ? "challenge" : f ? "focus" : c ? "challenge" : null;
  const onSwitch = f && c ? () => setView(shown === "focus" ? "challenge" : "focus") : undefined;

  if (shown === "challenge" && c) return <ChallengeView c={c} reload={challenge.reload} onSwitch={onSwitch} />;
  return <FocusView f={f} reload={focus.reload} onSwitch={onSwitch} />;
}

/** Window frame: a draggable header with the title, the body, and a row of buttons. */
function Shell({ icon, title, onSwitch, children, buttons }: { icon: ReactNode; title: ReactNode; onSwitch?: () => void; children: ReactNode; buttons: ReactNode }) {
  const hide = async () => {
    if (!isTauri) return;
    const { getCurrentWindow } = await import("@tauri-apps/api/window");
    await getCurrentWindow().hide();
  };
  return (
    <div className="flex h-screen select-none flex-col overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
      <div data-tauri-drag-region className="flex cursor-move items-center gap-2 px-3 pt-2.5 text-xs text-slate-500">
        {icon}
        <span data-tauri-drag-region className="truncate font-medium">{title}</span>
        <div className="ml-auto flex items-center gap-0.5">
          {onSwitch && (
            <button onClick={onSwitch} className="rounded p-0.5 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label="Show the other timer" title="Show the other timer">
              <ArrowLeftRight size={14} />
            </button>
          )}
          <button onClick={hide} className="rounded p-0.5 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label="Hide timer" title="Hide (the timer keeps going)">
            <X size={14} />
          </button>
        </div>
      </div>
      <div data-tauri-drag-region className="flex flex-1 flex-col justify-center px-4">
        {children}
      </div>
      <div className="flex items-center gap-2 border-t border-slate-100 px-3 py-2 dark:border-slate-800">{buttons}</div>
    </div>
  );
}

function OpenApp({ label = true }: { label?: boolean }) {
  return (
    <button
      onClick={() => isTauri && api.showMainWindow()}
      className="ml-auto inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs hover:bg-slate-100 dark:hover:bg-slate-800"
      title="Open FocusTrack"
    >
      <ExternalLink size={12} /> {label && "Open"}
    </button>
  );
}

function Progress({ pct, color }: { pct: number; color: string }) {
  return (
    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
      <div className={cx("h-full rounded-full", color)} style={{ width: `${Math.round(pct * 100)}%`, transition: "width 1s linear" }} />
    </div>
  );
}

function FocusView({ f, reload, onSwitch }: { f: FocusStatus | null; reload: () => void; onSwitch?: () => void }) {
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

  return (
    <Shell
      icon={f?.phase === "break" ? <Coffee size={13} className="text-emerald-500" /> : <Brain size={13} className="text-indigo-500" />}
      title={f ? `${f.paused ? "Paused" : f.phase === "break" ? "Break" : f.mode === "study" ? "Studying" : "Focusing"} · ${f.subject || f.label}` : "No session running"}
      onSwitch={onSwitch}
      buttons={
        <>
          {f && (f.paused || f.canPause) && (
            <button onClick={() => (f.paused ? api.unpauseFocus() : api.pauseFocus()).then(reload, reload)} className={chip}>
              {f.paused ? <Play size={12} /> : <Pause size={12} />} {f.paused ? "Resume" : "Pause"}
            </button>
          )}
          {f && (
            <button
              onClick={() => (f.endEarly === "allow" ? api.stopFocus("").then(reload, reload) : api.showMainWindow())}
              className={chip}
              title={f.endEarly === "allow" ? "End the session" : "Ending this session takes a step in FocusTrack"}
            >
              <Square size={12} /> End
            </button>
          )}
          <button
            onClick={toggleMusic}
            className={cx("inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs", musicOn ? "bg-indigo-600 text-white" : "bg-slate-100 dark:bg-slate-800")}
          >
            {musicOn ? <Pause size={12} /> : <Music size={12} />} {musicOn ? "Music on" : "Music"}
          </button>
          <OpenApp />
        </>
      }
    >
      <div className="tabular text-4xl font-semibold tracking-tight">{f ? countdown(left) : "--:--"}</div>
      <div className="mt-1 truncate text-xs text-slate-500">
        {f && f.rounds > 1 ? `Round ${f.round} of ${f.rounds} · ` : ""}
        {f?.plan.taskTitle ? f.plan.taskTitle : f?.goalText ? `Goal: ${f.goalText}` : blocked}
      </div>
      <Progress pct={pct} color={f?.phase === "break" ? "bg-emerald-500" : "bg-indigo-500"} />
    </Shell>
  );
}

function ChallengeView({ c, reload, onSwitch }: { c: Challenge; reload: () => void; onSwitch?: () => void }) {
  const now = useNow(1000);
  const [error, setError] = useState<string | null>(null);
  const total = c.limitMins * 60;
  const left = challengeSecsLeft(c, now);
  const low = left < TIME_LOW_SECS;

  const run = async (action: () => Promise<unknown>) => {
    setError(null);
    try {
      await action();
      reload();
    } catch (e) {
      setError(String(e).replace(/^Error: /, ""));
    }
  };

  const detail = error ?? (left === 0 ? "Time's up" : c.last ? `Last result: ${c.last}` : c.unlock ? `Solve it to open ${c.unlock.name}` : c.topics.join(", ") || "Solve and submit it on LeetCode");

  return (
    <Shell
      icon={<CodeXml size={13} className="text-amber-500" />}
      title={
        <>
          LeetCode · <span className={cx("capitalize", DIFFICULTY[c.difficulty])}>{c.difficulty}</span> · {c.title}
        </>
      }
      onSwitch={onSwitch}
      buttons={
        <>
          <button onClick={() => run(() => api.openUrl(c.url))} className={chip} title="Open the problem on LeetCode">
            <ExternalLink size={12} /> Problem
          </button>
          {!c.unlock && (
            <button onClick={() => run(() => api.finishChallenge(c.id, "accepted"))} className={chip} title="LeetCode accepted my solution">
              <CheckCircle2 size={12} /> Solved
            </button>
          )}
          <button onClick={() => run(() => api.finishChallenge(c.id, "given_up"))} className={chip}>
            <Flag size={12} /> Give up
          </button>
          <OpenApp label={false} />
        </>
      }
    >
      <div className={cx("tabular text-4xl font-semibold tracking-tight", low && "text-rose-600 dark:text-rose-400")}>{countdown(left)}</div>
      <div className={cx("mt-1 truncate text-xs", error ? "text-rose-600 dark:text-rose-400" : "text-slate-500")} title={detail}>
        {detail} · {c.limitMins} min limit
      </div>
      <Progress pct={total ? 1 - left / total : 0} color={low ? "bg-rose-500" : "bg-amber-500"} />
    </Shell>
  );
}
