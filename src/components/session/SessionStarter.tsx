import { useEffect, useState } from "react";
import { Play, ShieldCheck } from "lucide-react";
import { api } from "../../lib/api";
import { useLoad } from "../../lib/hooks";
import { fmtDuration } from "../../lib/format";
import type { BlockPreview, FocusPlan, Profile, StudyData, SyncDevice } from "../../lib/types";
import { Button, ErrorNote, Segmented, cx } from "../ui";
import { startSessionMusic } from "../FocusMusic";
import { BlockList } from "./BlockList";
import { END_EARLY_TEXT, FIELD } from "./profile";

type RunOn = "here" | "all" | "some";

export interface Preset {
  id: string;
  title: string;
  desc: string;
  plan: Pick<FocusPlan, "label" | "focusMins" | "breakMins" | "longBreakMins" | "rounds">;
}

export const FOCUS_PRESETS: Preset[] = [
  { id: "pomodoro", title: "Pomodoro", desc: "4 × 25 min, 5 min breaks, 15 min long break", plan: { label: "Pomodoro", focusMins: 25, breakMins: 5, longBreakMins: 15, rounds: 4 } },
  { id: "deep", title: "Deep work", desc: "50 minutes", plan: { label: "Deep work", focusMins: 50, breakMins: 0, longBreakMins: 0, rounds: 1 } },
  { id: "study", title: "Long session", desc: "90 minutes", plan: { label: "Focus", focusMins: 90, breakMins: 0, longBreakMins: 0, rounds: 1 } },
  { id: "custom", title: "Custom", desc: "Your own length, breaks and rounds", plan: { label: "Focus", focusMins: 30, breakMins: 5, longBreakMins: 0, rounds: 1 } },
];

/** Choose a plan and a blocking profile, and start a focus or study session. */
export function SessionStarter({
  mode,
  presets,
  defaultProfile,
  subjects,
  study,
  onStarted,
}: {
  mode: "focus" | "study";
  presets: Preset[];
  defaultProfile: string;
  subjects?: string[];
  /** Study: tasks to pick from. */
  study?: StudyData | null;
  onStarted: () => void;
}) {
  const profiles = useLoad(() => api.profiles(), []);
  const goals = useLoad(() => api.goals(), []);
  const [presetId, setPresetId] = useState(presets[0].id);
  const [plan, setPlan] = useState<FocusPlan>({ ...presets[0].plan, profileId: null, mode, subject: null, goalText: null, goalId: null, task: null, taskTitle: null });
  const [preview, setPreview] = useState<BlockPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  // Other devices to run the session on (#71): only offered when signed in to sync.
  const sync = useLoad(() => api.syncStatus(), []);
  const signedIn = Boolean(sync.data?.signedIn);
  const devices = useLoad(() => (signedIn ? api.syncDevices() : Promise.resolve([])), [signedIn]);
  const others = (devices.data ?? []).filter((d) => !d.current);
  const [runOn, setRunOn] = useState<RunOn>("here");
  const [picked, setPicked] = useState<string[]>([]);

  // Pick the default profile once profiles load.
  useEffect(() => {
    if (profiles.data && plan.profileId === null) {
      const p = profiles.data.find((x) => x.name === defaultProfile) ?? profiles.data[0];
      if (p?.id) setPlan((pl) => ({ ...pl, profileId: p.id }));
    }
  }, [profiles.data, defaultProfile, plan.profileId]);

  useEffect(() => {
    setPreview(null);
    if (plan.profileId != null && plan.profileId > 0) api.previewProfile(plan.profileId).then(setPreview).catch((e) => setError(String(e)));
  }, [plan.profileId]);

  const total = plan.focusMins * plan.rounds + (plan.rounds - 1) * plan.breakMins;
  const profile = profiles.data?.find((p) => p.id === plan.profileId) ?? null;
  // The chosen subject's open tasks (all of them with no subject).
  const chosen = study?.subjects.find((x) => x.name.toLowerCase() === (plan.subject ?? "").trim().toLowerCase());
  const tasks = (study?.tasks ?? []).filter((t) => !t.doneAt && (!plan.subject?.trim() || (chosen && t.subjectId === chosen.id)));
  const customGoals = (goals.data ?? []).filter((g) => g.enabled && g.state !== "achieved");

  const start = async () => {
    setError(null);
    setStarting(true);
    try {
      const label = mode === "study" ? (plan.subject?.trim() || "Study") : plan.label;
      const also = runOn === "all" ? ["*"] : runOn === "some" ? picked : [];
      if (runOn === "some" && also.length === 0) throw new Error("Choose at least one other device, or run it on this device only.");
      await api.startFocus({ ...plan, label, profileId: plan.profileId && plan.profileId > 0 ? plan.profileId : null }, also);
      // Started from a click, so the browser engine lets the music play.
      startSessionMusic();
      onStarted();
    } catch (e) {
      setError(String(e));
    } finally {
      setStarting(false);
    }
  };

  return (
    <div>
      <ErrorNote error={error} />
      <PresetPicker
        presets={presets}
        chosen={presetId}
        onPick={(p) => {
          setPresetId(p.id);
          setPlan({ ...plan, ...p.plan, label: mode === "focus" ? p.plan.label : plan.label });
        }}
      />

      <div className="mt-4 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
        {mode === "study" ? (
          <label>
            <span className="mb-1 block text-slate-500">Subject</span>
            <input list="ft-subjects" value={plan.subject ?? ""} maxLength={60} placeholder="e.g. Maths" onChange={(e) => setPlan({ ...plan, subject: e.target.value, task: null, taskTitle: null })} className={cx(FIELD, "w-full")} />
            <datalist id="ft-subjects">
              {(subjects ?? []).map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          </label>
        ) : (
          <label>
            <span className="mb-1 block text-slate-500">Session name</span>
            <input value={plan.label} maxLength={80} onChange={(e) => setPlan({ ...plan, label: e.target.value })} className={cx(FIELD, "w-full")} />
          </label>
        )}
        {mode === "study" && tasks.length > 0 && (
          <label>
            <span className="mb-1 block text-slate-500">Task (optional)</span>
            <select
              value={plan.task ?? ""}
              onChange={(e) => {
                const t = tasks.find((x) => x.id === e.target.value);
                const subject = study?.subjects.find((x) => x.id === t?.subjectId)?.name;
                setPlan({ ...plan, task: t?.id ?? null, taskTitle: t?.title ?? null, subject: subject ?? plan.subject });
              }}
              className={cx(FIELD, "w-full")}
            >
              <option value="">No task</option>
              {tasks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          <span className="mb-1 block text-slate-500">Goal for this session (optional)</span>
          <input
            list="ft-goals"
            value={plan.goalText ?? ""}
            maxLength={120}
            placeholder="e.g. Finish the assignment"
            onChange={(e) => {
              const text = e.target.value;
              const match = customGoals.find((g) => g.label === text);
              setPlan({ ...plan, goalText: text, goalId: match?.id ?? null });
            }}
            className={cx(FIELD, "w-full")}
          />
          <datalist id="ft-goals">
            {customGoals.filter((g) => g.kind === "custom").map((g) => (
              <option key={g.id} value={g.label} />
            ))}
          </datalist>
        </label>
        {presetId === "custom" && <CustomLength plan={plan} onChange={setPlan} />}
        <label className="sm:col-span-2">
          <span className="mb-1 block text-slate-500">Blocking profile</span>
          <select value={plan.profileId ?? 0} onChange={(e) => setPlan({ ...plan, profileId: Number(e.target.value) || -1 })} className={cx(FIELD, "w-full")}>
            <option value={-1}>No blocking</option>
            {profiles.data?.map((p) => (
              <option key={p.id!} value={p.id!}>
                {p.name}
                {p.mode === "allow_only" ? " (allow only)" : ""}
              </option>
            ))}
          </select>
        </label>
      </div>

      {signedIn && others.length > 0 && <RunOnPicker others={others} runOn={runOn} onRunOn={setRunOn} picked={picked} onPicked={setPicked} />}

      {profile && <SessionBlocking profile={profile} preview={preview} />}

      <div className="mt-5 flex items-center gap-3">
        <Button variant="primary" onClick={start} disabled={starting || (mode === "focus" && !plan.label.trim())}>
          <Play size={14} /> {mode === "study" ? "Start studying" : "Start"}
        </Button>
        <span className="text-sm text-slate-500">
          {plan.rounds > 1 ? `${plan.rounds} rounds · about ${fmtDuration(total * 60)} total` : fmtDuration(plan.focusMins * 60)}
        </span>
      </div>
    </div>
  );
}

function PresetPicker({ presets, chosen, onPick }: { presets: Preset[]; chosen: string; onPick: (p: Preset) => void }) {
  return (
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      {presets.map((p) => (
        <button
          key={p.id}
          type="button"
          onClick={() => onPick(p)}
          className={cx(
            "rounded-lg border p-3 text-left transition-colors",
            chosen === p.id ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-950/50" : "border-slate-200 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800",
          )}
        >
          <div className="text-sm font-medium">{p.title}</div>
          <div className="text-xs text-slate-500">{p.desc}</div>
        </button>
      ))}
    </div>
  );
}

/** A custom plan's length, rounds and breaks. */
function CustomLength({ plan, onChange: setPlan }: { plan: FocusPlan; onChange: (plan: FocusPlan) => void }) {
  const num = (v: string, min: number, max: number) => Math.max(min, Math.min(max, Number(v) || min));
  return (
      <>
        <label>
          <span className="mb-1 block text-slate-500">Minutes per round</span>
          <input type="number" min={1} max={240} value={plan.focusMins} onChange={(e) => setPlan({ ...plan, focusMins: num(e.target.value, 1, 240) })} className={cx(FIELD, "w-full")} />
        </label>
        <label>
          <span className="mb-1 block text-slate-500">Rounds</span>
          <input type="number" min={1} max={12} value={plan.rounds} onChange={(e) => setPlan({ ...plan, rounds: num(e.target.value, 1, 12) })} className={cx(FIELD, "w-full")} />
        </label>
        <label>
          <span className="mb-1 block text-slate-500">Break (minutes)</span>
          <input type="number" min={0} max={60} value={plan.breakMins} onChange={(e) => setPlan({ ...plan, breakMins: Math.max(0, Math.min(60, Number(e.target.value) || 0)) })} className={cx(FIELD, "w-full")} />
        </label>
        <label>
          <span className="mb-1 block text-slate-500">Long break every 4 rounds</span>
          <input type="number" min={0} max={90} value={plan.longBreakMins} onChange={(e) => setPlan({ ...plan, longBreakMins: Math.max(0, Math.min(90, Number(e.target.value) || 0)) })} className={cx(FIELD, "w-full")} />
        </label>
      </>
  );
}

/** Other devices to run the session on (#71). */
function RunOnPicker({
  others,
  runOn,
  onRunOn,
  picked,
  onPicked,
}: {
  others: SyncDevice[];
  runOn: RunOn;
  onRunOn: (r: RunOn) => void;
  picked: string[];
  onPicked: (ids: string[]) => void;
}) {
  return (
      <div className="mt-4 text-sm">
        <span className="mb-1 block text-slate-500">Run on</span>
        <Segmented<RunOn>
          value={runOn}
          onChange={onRunOn}
          options={[
            { value: "here", label: "This device" },
            { value: "all", label: "All my devices" },
            { value: "some", label: "Choose…" },
          ]}
        />
        {runOn === "some" && (
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
            {others.map((d) => (
              <label key={d.id} className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={picked.includes(d.id)}
                  onChange={(e) => onPicked(e.target.checked ? [...picked, d.id] : picked.filter((x) => x !== d.id))}
                />
                {d.name}
              </label>
            ))}
          </div>
        )}
        {runOn !== "here" && (
          <p className="mt-1 text-xs text-slate-500">
            The other devices join at their next sync (usually within a minute) and use the same blocking profile.
            Ending the session on any of them ends it everywhere.
          </p>
        )}
      </div>
  );
}

/** What the chosen profile blocks, and how the session can end early. */
function SessionBlocking({ profile, preview }: { profile: Profile; preview: BlockPreview | null }) {
  return (
      <div className="mt-4 rounded-lg border border-slate-200 p-3 dark:border-slate-700">
        <div className="mb-2 flex flex-wrap items-center gap-2 text-sm font-medium">
          <ShieldCheck size={16} className="text-indigo-500" /> During this session
          <span className="text-xs font-normal text-slate-500">
            · until the whole session ends{profile.unblockOnBreaks ? " (open during breaks)" : ", breaks included"} · {END_EARLY_TEXT[profile.endEarly]}
          </span>
        </div>
        {preview ? <BlockList preview={preview} /> : <p className="text-xs text-slate-500">Working out what will be blocked…</p>}
      </div>
  );
}
