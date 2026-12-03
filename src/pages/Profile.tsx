import { ChevronRight, Flame, History, Settings, ShieldCheck, Trophy, User, type LucideIcon } from "lucide-react";
import { api } from "../lib/api";
import { useLoad } from "../lib/hooks";
import { openPage, type PageId } from "../lib/nav";
import { PageHeader } from "../components/ui";

const LINKS: { id: PageId; label: string; desc: string; icon: LucideIcon }[] = [
  { id: "history", label: "History", desc: "Everything recorded, with search and export", icon: History },
  { id: "progress", label: "Achievements", desc: "Streaks, achievements and your weekly review", icon: Trophy },
  { id: "settings", label: "Settings", desc: "Tracking, notifications, devices and sync, privacy", icon: Settings },
  { id: "blocking", label: "Focus & blocking", desc: "Blocking profiles, Focus first and schedules", icon: ShieldCheck },
];

/** Profile (#95): who's signed in, and the way to History, Achievements and Settings. */
export default function Profile() {
  const sync = useLoad(() => api.syncStatus(), []);
  const progress = useLoad(() => api.progress(), []);
  const earned = progress.data?.achievements.filter((a) => a.earned).length ?? 0;
  const s = sync.data;
  return (
    <>
      <PageHeader title="Profile" />
      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-4 rounded-xl border border-slate-200 bg-white p-5 sm:grid-cols-[auto_minmax(0,1fr)_auto] dark:border-slate-800 dark:bg-slate-900">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-indigo-600 dark:bg-indigo-950 dark:text-indigo-300">
          <User size={22} />
        </div>
        <div className="min-w-0">
          <div className="truncate font-medium">{s?.signedIn && s.email ? s.email : "Not signed in"}</div>
          <div className="text-sm text-slate-500">
            {s?.signedIn ? `${s.deviceName} · end-to-end encrypted sync` : "Your data stays on this device. Sign in under Settings to use several devices."}
          </div>
        </div>
        {progress.data && (
          <div className="col-span-2 flex flex-wrap gap-5 text-sm sm:col-span-1">
            <span className="inline-flex items-center gap-1.5" title="Focus streak">
              <Flame size={16} className="text-orange-500" />
              {progress.data.streaks.find((x) => x.kind === "focus")?.days ?? 0} day streak
            </span>
            <span className="inline-flex items-center gap-1.5" title="Achievements">
              <Trophy size={16} className="text-amber-500" />
              {earned} of {progress.data.achievements.length}
            </span>
          </div>
        )}
      </div>
      <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        {LINKS.map(({ id, label, desc, icon: Icon }) => (
          <li key={id}>
            <button
              type="button"
              onClick={() => openPage(id)}
              className="flex w-full items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 text-left hover:border-indigo-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-indigo-700"
            >
              <Icon size={19} className="shrink-0 text-indigo-500" />
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{label}</span>
                <span className="block text-sm text-slate-500">{desc}</span>
              </span>
              <ChevronRight size={16} className="shrink-0 text-slate-400" />
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
