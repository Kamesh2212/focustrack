import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import { useLoad } from "../../lib/hooks";
import { PRESETS, clearStudyPick, studyPick, usualProfile, type SessionMode, type Timing } from "../../lib/session";
import type { BlockPreview, FocusPlan } from "../../lib/types";
import { startSessionMusic } from "../FocusMusic";

/** Everything the New session form holds, and starting it (#113). One set for both layouts. */
export function useSessionForm(mode: SessionMode, onStarted: () => void) {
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

  return {
    mode, signedIn, others, profiles: profiles.data, profileId, setPicked, profile, preview,
    presetId, preset, pickPreset, timing, editTiming,
    name, setName, subject, setSubject, taskId, setTaskId, goalText, setGoalText, subjects, tasks, openGoals,
    alsoOn, setAlsoOn, error, starting, start,
  };
}

export type SessionForm = ReturnType<typeof useSessionForm>;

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
