import { Activity, Brain, Coffee, Lock, Moon, Pause } from "lucide-react";
import { useNow } from "../../lib/hooks";
import { countdown, fmtDuration, tsMs } from "../../lib/format";
import { openPage } from "../../lib/nav";
import type { FocusStatus, LiveStatus } from "../../lib/types";
import { cx } from "../ui";

/** What the tracker sees right now. */
export function LiveBanner({ live }: { live: LiveStatus }) {
  const now = useNow();
  const elapsed = live.since ? Math.max(0, (now - tsMs(live.since)) / 1000) : 0;
  const view = {
    active: {
      icon: Activity,
      tone: "bg-emerald-500",
      text: live.appName ? `Using ${live.appName}${live.domain ? ` · ${live.domain}` : ""}` : "Active",
    },
    idle: { icon: Moon, tone: "bg-amber-500", text: "Idle — no keyboard or mouse input" },
    locked: { icon: Lock, tone: "bg-slate-400", text: "Computer locked" },
    paused: {
      icon: Pause,
      tone: "bg-slate-400",
      text: live.appName
        ? `Tracking paused · still counting ${live.domain ?? live.appName} (it has a limit)`
        : "Tracking paused · apps and sites with limits still count",
    },
    starting: { icon: Activity, tone: "bg-slate-400", text: "Starting tracker…" },
  }[live.state];
  const Icon = view.icon;
  return (
    <div className="mb-6 flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <span className="relative flex h-2.5 w-2.5">
        {live.state === "active" && <span className={cx("absolute inline-flex h-full w-full animate-ping rounded-full opacity-60", view.tone)} />}
        <span className={cx("relative inline-flex h-2.5 w-2.5 rounded-full", view.tone)} />
      </span>
      <Icon size={16} className="text-slate-500" />
      <span className="text-sm font-medium">{view.text}</span>
      {live.since && (
        <span className="tabular ml-auto text-sm text-slate-500 dark:text-slate-400">
          {live.state === "idle" ? "idle for" : "current session"} {fmtDuration(elapsed)}
        </span>
      )}
    </div>
  );
}

/** The running session, linking to its page. */
export function FocusBanner({ f }: { f: FocusStatus }) {
  const now = useNow();
  const left = Math.max(0, (tsMs(f.endsAt) - now) / 1000);
  const Icon = f.phase === "focus" ? Brain : Coffee;
  const where = f.mode === "study" ? "study" : "focus";
  return (
    <button
      type="button"
      onClick={() => openPage(where)}
      aria-label={`Open ${f.mode === "study" ? "Study" : "Focus Mode"}`}
      className="mb-3 flex w-full items-center gap-3 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-left text-sm text-indigo-800 hover:bg-indigo-100 dark:border-indigo-900 dark:bg-indigo-950/50 dark:text-indigo-200 dark:hover:bg-indigo-950"
    >
      <Icon size={16} />
      <span className="font-medium">{f.phase === "focus" ? `Focusing: ${f.label}` : "On a break"}</span>
      {f.rounds > 1 && <span className="text-indigo-600/80 dark:text-indigo-300/80">round {f.round} of {f.rounds}</span>}
      <span className="tabular ml-auto font-medium">{countdown(left)} left</span>
    </button>
  );
}
