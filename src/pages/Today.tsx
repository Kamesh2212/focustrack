import { useEffect, useState } from "react";
import { BarChart3, NotebookPen, Play, SlidersHorizontal, Target } from "lucide-react";
import { api } from "../lib/api";
import { useLoad } from "../lib/hooks";
import { fmtDuration } from "../lib/format";
import { openPage } from "../lib/nav";
import type { StudyData } from "../lib/types";
import { Button, Card, ErrorNote, PageHeader, Segmented, cx } from "../components/ui";
import { ActiveSession } from "../components/session/ActiveSession";
import { FocusFirstBanner } from "../components/FocusFirst";
import { GoalManager } from "../components/Goals";
import { PhoneAccessBanner } from "../components/PhoneAccess";
import { ScheduleBanner } from "../components/Schedules";
import { startSessionMusic } from "../components/FocusMusic";
import { Numbers } from "../components/Numbers";

type Mode = "focus" | "study";

const LENGTHS = [
  { id: "25", label: "25 min", focusMins: 25, breakMins: 0, longBreakMins: 0, rounds: 1 },
  { id: "50", label: "50 min", focusMins: 50, breakMins: 0, longBreakMins: 0, rounds: 1 },
  { id: "90", label: "90 min", focusMins: 90, breakMins: 0, longBreakMins: 0, rounds: 1 },
  { id: "pomodoro", label: "Pomodoro 4 × 25", focusMins: 25, breakMins: 5, longBreakMins: 15, rounds: 4 },
];

function remembered(key: string, fallback: string): string {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}

function remember(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* only a convenience */
  }
}

/** Two taps to a session; everything else is under More options. */
function QuickStart({ study, onStarted }: { study: StudyData | null; onStarted: () => void }) {
  const profiles = useLoad(() => api.profiles(), []);
  const [mode, setMode] = useState<Mode>(() => (remembered("ft-quick-mode", "focus") === "study" ? "study" : "focus"));
  const [length, setLength] = useState(() => remembered("ft-quick-length", "25"));
  const [subject, setSubject] = useState("");
  const [profileId, setProfileId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const plan = LENGTHS.find((l) => l.id === length) ?? LENGTHS[0];
  const field = "rounded-md border border-slate-200 bg-white px-2 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900";

  // Each mode starts with its usual blocking profile.
  useEffect(() => {
    const list = profiles.data ?? [];
    const usual = list.find((p) => p.name === (mode === "study" ? "Study Mode" : "Work Mode")) ?? list[0];
    setProfileId(usual?.id ?? null);
  }, [profiles.data, mode]);

  const start = async () => {
    setError(null);
    setBusy(true);
    remember("ft-quick-mode", mode);
    remember("ft-quick-length", plan.id);
    try {
      await api.startFocus({
        label: mode === "study" ? subject || "Study" : "Focus",
        focusMins: plan.focusMins,
        breakMins: plan.breakMins,
        longBreakMins: plan.longBreakMins,
        rounds: plan.rounds,
        profileId,
        mode,
        subject: mode === "study" ? subject || null : null,
        goalText: null,
        goalId: null,
        task: null,
        taskTitle: null,
      });
      startSessionMusic();
      onStarted();
    } catch (e) {
      setError(String(e).replace(/^Error: /, ""));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <ErrorNote error={error} />
      <Segmented<Mode>
        value={mode}
        onChange={setMode}
        options={[
          { value: "focus", label: "Focus" },
          { value: "study", label: "Study" },
        ]}
      />
      <div className="flex flex-wrap gap-2" role="group" aria-label="Length">
        {LENGTHS.map((l) => (
          <button
            key={l.id}
            type="button"
            aria-pressed={plan.id === l.id}
            onClick={() => setLength(l.id)}
            className={cx(
              "rounded-full border px-3.5 py-1.5 text-sm",
              plan.id === l.id
                ? "border-indigo-600 bg-indigo-600 text-white"
                : "border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800",
            )}
          >
            {l.label}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2 text-sm">
        {mode === "study" && (
          <select value={subject} onChange={(e) => setSubject(e.target.value)} className={field} aria-label="Subject">
            <option value="">No subject</option>
            {study?.subjects
              .filter((s) => !s.archived)
              .map((s) => (
                <option key={s.id} value={s.name}>
                  {s.name}
                </option>
              ))}
          </select>
        )}
        <select value={profileId ?? 0} onChange={(e) => setProfileId(Number(e.target.value) || null)} className={field} aria-label="Blocks">
          <option value={0}>No blocking</option>
          {profiles.data?.map((p) => (
            <option key={p.id!} value={p.id!}>
              Blocks with {p.name}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" onClick={start} disabled={busy || !profiles.data}>
          <Play size={14} /> Start {mode === "study" ? "studying" : "focusing"}
        </Button>
        <Button onClick={() => openPage(mode)}>
          <SlidersHorizontal size={14} /> More options
        </Button>
      </div>
    </div>
  );
}

/** Today (#96): start or follow a session, and the day at a glance. The charts are in Analytics. */
export default function Today() {
  const { data, error, reload } = useLoad(() => api.focus(), [], 5000);
  const study = useLoad(() => api.study(), [], 60000);
  const focusOnly = useLoad(() => api.focus("focus"), [], 60000);
  const day = useLoad(() => api.dashboard("all"), [], 60000);
  const limits = useLoad(() => api.limits(), [], 60000);
  const refresh = () => {
    reload();
    study.reload();
    focusOnly.reload();
  };
  const used = (limits.data ?? []).filter((l) => l.enabled && l.usedSecs * 100 >= (l.dailyLimitSecs + l.extraSecs) * l.warnPct);
  const active = data?.active ?? null;

  return (
    <>
      <PageHeader title="Today" subtitle={new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })} />
      <ErrorNote error={error} />
      <PhoneAccessBanner />
      {!active && (
        <>
          <ScheduleBanner />
          <FocusFirstBanner />
        </>
      )}
      <Card title={active ? (active.mode === "study" ? "Studying" : "Focusing") : "Start a session"}>
        {active && data ? <ActiveSession f={active} stopPhrase={data.stopPhrase} onChange={refresh} /> : <QuickStart study={study.data} onStarted={refresh} />}
      </Card>

      <div className="mt-4">
        <Numbers
          items={[
            { label: "Focused", value: fmtDuration(focusOnly.data?.todaySecs ?? 0) },
            { label: "Studied", value: fmtDuration(study.data?.todaySecs ?? 0) },
            { label: "Active time", value: fmtDuration(day.data?.uniqueActiveSecs ?? 0), hint: "All devices, overlaps counted once" },
          ]}
        />
      </div>

      <Card className="mt-4" title="Goals">
        <GoalManager compact />
      </Card>

      <div className="mt-4 flex flex-wrap gap-2">
        <Button onClick={() => openPage("limits")}>
          <Target size={15} className={used.length ? "text-amber-500" : undefined} />
          {used.length ? `Usage limits · ${used.length} nearly or fully used` : "Usage limits"}
        </Button>
        <Button onClick={() => openPage("notes")}>
          <NotebookPen size={15} /> Notes
        </Button>
        <Button onClick={() => openPage("overview")}>
          <BarChart3 size={15} /> All of today
        </Button>
      </div>
    </>
  );
}
