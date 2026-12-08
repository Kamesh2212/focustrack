import { useEffect, useState, type ReactNode } from "react";
import { Play } from "lucide-react";
import { api } from "../../lib/api";
import { useLoad, useNow } from "../../lib/hooks";
import { fmtDuration } from "../../lib/format";
import { openPage } from "../../lib/nav";
import { PRESETS, clearStudyPick, planBlocks, planMinutes, profileSummary, studyPick, usualProfile, type SessionMode, type Timing } from "../../lib/session";
import type { BlockPreview, FocusPlan, Profile, SyncDevice } from "../../lib/types";
import { Card, ErrorNote, FIELD, cx } from "../ui";
import { FocusMusicCard, startSessionMusic } from "../FocusMusic";
import { BlockList } from "./BlockList";
import { END_EARLY_TEXT } from "./profile";

const LABEL = "flex flex-col gap-1.5 text-xs text-muted";

/** Set up a focus or study session and start it (#113). */
export function SessionStarter({ mode, onStarted }: { mode: SessionMode; onStarted: () => void }) {
  const profiles = useLoad(() => api.profiles(), []);
  const goals = useLoad(() => api.goals(), []);
  const study = useLoad(() => (mode === "study" ? api.study() : Promise.resolve(null)), [mode]);
  // Other devices to run the session on (#71): only offered when signed in to sync.
  const sync = useLoad(() => api.syncStatus(), []);
  const signedIn = Boolean(sync.data?.signedIn);
  const devices = useLoad(() => (signedIn ? api.syncDevices() : Promise.resolve([])), [signedIn]);
  const others = (devices.data ?? []).filter((d) => !d.current);

  const [presetId, setPresetId] = useState(PRESETS[0].id);
  const [timing, setTiming] = useState<Timing>(PRESETS[0]);
  const [name, setName] = useState("");
  // A task picked on Study ("Study this") comes in already chosen.
  const [subject, setSubject] = useState(() => (mode === "study" ? (studyPick()?.subject ?? "") : ""));
  const [taskId, setTaskId] = useState(() => (mode === "study" ? (studyPick()?.taskId ?? "") : ""));
  useEffect(() => clearStudyPick(), []);
  const [goalText, setGoalText] = useState("");
  // undefined until picked: then the mode's usual profile; null is "no blocking".
  const [picked, setPicked] = useState<number | null | undefined>(undefined);
  const [alsoOn, setAlsoOn] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);

  const usual = profiles.data?.find((p) => p.name === usualProfile(mode)) ?? profiles.data?.[0];
  const profileId = picked === undefined ? (usual?.id ?? null) : picked;
  const profile = profiles.data?.find((p) => p.id === profileId) ?? null;
  const preview = usePreview(profileId, setError);

  const subjects = (study.data?.subjects ?? []).filter((x) => !x.archived);
  const chosenSubject = subjects.find((x) => x.name.toLowerCase() === subject.trim().toLowerCase());
  const tasks = (study.data?.tasks ?? []).filter((t) => !t.doneAt && !t.deleted && (!subject.trim() || t.subjectId === chosenSubject?.id));
  const task = tasks.find((t) => t.id === taskId) ?? null;
  const openGoals = (goals.data ?? []).filter((g) => g.enabled && g.state !== "achieved");
  const preset = PRESETS.find((p) => p.id === presetId) ?? PRESETS[0];

  const pickPreset = (id: string) => {
    const p = PRESETS.find((x) => x.id === id) ?? PRESETS[0];
    setPresetId(p.id);
    if (p.id !== "custom") setTiming(p);
  };
  const editTiming = (t: Partial<Timing>) => {
    setPresetId("custom");
    setTiming({ ...timing, ...t });
  };

  const start = async () => {
    setError(null);
    setStarting(true);
    try {
      const fallback = mode === "study" ? subject.trim() || "Study" : preset.id === "custom" ? "Focus" : preset.title;
      const plan: FocusPlan = {
        focusMins: timing.focusMins,
        breakMins: timing.breakMins,
        longBreakMins: timing.longBreakMins,
        rounds: timing.rounds,
        label: name.trim() || fallback,
        profileId,
        mode,
        subject: mode === "study" ? subject.trim() || null : null,
        goalText: goalText.trim() || null,
        goalId: openGoals.find((g) => g.label === goalText.trim())?.id ?? null,
        task: task?.id ?? null,
        taskTitle: task?.title ?? null,
      };
      await api.startFocus(plan, alsoOn);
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
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
      <div className="flex min-w-0 flex-col gap-5 lg:col-span-8">
        <Card title="Plan">
          <div role="group" aria-label="Plan" className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {PRESETS.map((p) => (
              <Tile key={p.id} on={presetId === p.id} title={p.title} desc={p.desc} onClick={() => pickPreset(p.id)} />
            ))}
          </div>
          <div className="mt-3.5 flex flex-wrap items-end gap-4 rounded-2xl bg-sunken p-3.5">
            <NumberField label="Focus block (min)" value={timing.focusMins} min={1} max={240} onChange={(focusMins) => editTiming({ focusMins })} />
            <NumberField label="Short break (min)" value={timing.breakMins} min={0} max={60} onChange={(breakMins) => editTiming({ breakMins })} />
            <NumberField label="Long break, every 4 rounds" value={timing.longBreakMins} min={0} max={90} onChange={(longBreakMins) => editTiming({ longBreakMins })} />
            <NumberField label="Rounds" value={timing.rounds} min={1} max={12} onChange={(rounds) => editTiming({ rounds })} />
            <span className="pb-2.5 text-xs text-muted">about {fmtDuration(planMinutes(timing) * 60)} in all</span>
          </div>
        </Card>

        <Card title="What you'll work on">
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            {mode === "study" && (
              <label className={LABEL}>
                Subject
                <input
                  list="ft-subjects"
                  value={subject}
                  maxLength={60}
                  placeholder="e.g. Maths"
                  onChange={(e) => {
                    setSubject(e.target.value);
                    setTaskId("");
                  }}
                  className={FIELD}
                />
                <datalist id="ft-subjects">
                  {subjects.map((x) => (
                    <option key={x.id} value={x.name} />
                  ))}
                </datalist>
              </label>
            )}
            {mode === "study" && (
              <label className={LABEL}>
                Task
                <select
                  value={taskId}
                  onChange={(e) => {
                    const t = tasks.find((x) => x.id === e.target.value);
                    setTaskId(t?.id ?? "");
                    const owner = subjects.find((x) => x.id === t?.subjectId);
                    if (owner) setSubject(owner.name);
                  }}
                  className={FIELD}
                >
                  <option value="">{tasks.length ? "No task" : "No open tasks"}</option>
                  {tasks.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                      {t.due ? ` · due ${t.due}` : ""}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className={LABEL}>
              Session name
              <input value={name} maxLength={80} placeholder={mode === "study" ? subject.trim() || "Study" : preset.id === "custom" ? "Focus" : preset.title} onChange={(e) => setName(e.target.value)} className={FIELD} />
            </label>
            <label className={LABEL}>
              Goal for this session
              <input list="ft-goals" value={goalText} maxLength={120} placeholder="e.g. Finish the assignment" onChange={(e) => setGoalText(e.target.value)} className={FIELD} />
              <datalist id="ft-goals">
                {openGoals
                  .filter((g) => g.kind === "custom")
                  .map((g) => (
                    <option key={g.id} value={g.label} />
                  ))}
              </datalist>
            </label>
          </div>
        </Card>

        <Card
          title="Blocking"
          action={
            <button type="button" onClick={() => openPage("blocking")} className="text-xs text-focus-ink hover:underline">
              Edit profiles
            </button>
          }
        >
          <div role="group" aria-label="Blocking profile" className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5">
            <Tile on={profileId === null} title="None" desc="Just a timer" onClick={() => setPicked(null)} />
            {profiles.data?.map((p) => (
              <Tile key={p.name} on={p.id === profileId} title={p.name} desc={profileSummary(p)} onClick={() => setPicked(p.id)} />
            ))}
          </div>
        </Card>

        <FocusMusicCard />
      </div>

      <aside aria-label="Summary" className="lg:sticky lg:top-6 lg:col-span-4">
        <Card>
          <div className="flex flex-col gap-[18px]">
            <Summary timing={timing} title={preset.title} />
            <Divided>
              <HeldBack profile={profile} preview={preview} />
            </Divided>
            {signedIn && others.length > 0 && (
              <Divided>
                <AlsoRunOn others={others} picked={alsoOn} onPicked={setAlsoOn} />
              </Divided>
            )}
            <ErrorNote error={error} />
            <button
              type="button"
              onClick={start}
              disabled={starting}
              className="inline-flex h-[52px] items-center justify-center gap-2 rounded-2xl bg-focus text-[15px] font-semibold text-on-focus transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              <Play size={16} /> {mode === "study" ? "Start studying" : "Start focusing"}
            </button>
          </div>
        </Card>
      </aside>
    </div>
  );
}

/** What a profile blocks, loaded when the choice changes. */
function usePreview(profileId: number | null, onError: (e: string) => void): BlockPreview | null {
  const [loaded, setLoaded] = useState<{ id: number; preview: BlockPreview } | null>(null);
  useEffect(() => {
    if (profileId === null) return;
    let live = true;
    api.previewProfile(profileId).then(
      (preview) => live && setLoaded({ id: profileId, preview }),
      (e) => live && onError(String(e)),
    );
    return () => {
      live = false;
    };
  }, [profileId, onError]);
  return loaded?.id === profileId ? loaded.preview : null;
}

/** A pickable card: a plan or a blocking profile. */
function Tile({ on, title, desc, onClick }: { on: boolean; title: string; desc: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cx(
        "flex min-w-0 flex-col items-start gap-1 rounded-2xl border p-3.5 text-left transition-colors",
        on ? "border-focus bg-focus-soft" : "border-line-strong hover:bg-sunken",
      )}
    >
      <span className="text-sm font-semibold">{title}</span>
      <span className="text-xs text-muted">{desc}</span>
    </button>
  );
}

function NumberField({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (n: number) => void }) {
  return (
    <label className={cx(LABEL, "w-[120px]")}>
      {label}
      <input type="number" min={min} max={max} value={value} onChange={(e) => onChange(Math.max(min, Math.min(max, Math.round(Number(e.target.value)) || min)))} className={FIELD} />
    </label>
  );
}

function Divided({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-2.5 border-t border-line pt-4">{children}</div>;
}

/** Name, length, end time and the rounds as a strip. */
function Summary({ timing, title }: { timing: Timing; title: string }) {
  const now = useNow(30_000);
  const mins = planMinutes(timing);
  const ends = new Date(now + mins * 60_000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return (
    <div>
      <p className="text-xs text-muted">You're about to start</p>
      <p className="mt-1 font-display text-2xl font-semibold">
        {title} · {fmtDuration(mins * 60)}
      </p>
      <p className="mt-1 text-[13px] text-muted">
        {timing.rounds > 1 ? `${timing.rounds} × ${timing.focusMins} min · ` : ""}ends around {ends}
      </p>
      <div className="mt-3.5 flex h-2.5 gap-1" aria-hidden="true">
        {planBlocks(timing).map((b, i) => (
          <span key={i} style={{ flex: b.mins }} className={cx("rounded", b.kind === "focus" ? "bg-focus" : "bg-line-strong")} />
        ))}
      </div>
    </div>
  );
}

/** What the chosen profile blocks, and how the session can end early. */
function HeldBack({ profile, preview }: { profile: Profile | null; preview: BlockPreview | null }) {
  if (!profile) return <p className="text-xs text-muted">No blocking: just a timer. Everything stays open.</p>;
  return (
    <>
      <span className="text-xs text-muted">{profile.mode === "allow_only" ? `${profile.name} allows only` : `${profile.name} holds back`}</span>
      {preview ? <BlockList preview={preview} /> : <p className="text-xs text-muted">Working out what will be blocked…</p>}
      <p className="text-xs leading-relaxed text-muted">
        {profile.unblockOnBreaks ? "Opens again during breaks." : "Stays on through breaks."} {END_EARLY_TEXT[profile.endEarly]}.
      </p>
    </>
  );
}

/** Other devices to run the session on (#71). */
function AlsoRunOn({ others, picked, onPicked }: { others: SyncDevice[]; picked: string[]; onPicked: (ids: string[]) => void }) {
  return (
    <fieldset className="flex flex-col gap-2.5">
      <legend className="mb-2.5 text-xs text-muted">Also run on</legend>
      {others.map((d) => (
        <label key={d.id} className="flex items-center gap-2.5 text-[13px]">
          <input
            type="checkbox"
            checked={picked.includes(d.id)}
            onChange={(e) => onPicked(e.target.checked ? [...picked, d.id] : picked.filter((x) => x !== d.id))}
            className="h-4 w-4 accent-[var(--ft-focus)]"
          />
          {d.name}
          <span className="ml-auto text-[11px] text-muted">{d.online ? "online" : "offline"}</span>
        </label>
      ))}
      {picked.length > 0 && (
        <p className="text-xs leading-relaxed text-muted">
          They join at their next sync, usually within a minute, with the same blocking. Ending the session on any of them ends it everywhere.
        </p>
      )}
    </fieldset>
  );
}
