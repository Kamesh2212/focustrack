import { useEffect, useState } from "react";
import { Play, SlidersHorizontal } from "lucide-react";
import { api } from "../../lib/api";
import { useLoad } from "../../lib/hooks";
import { usePhoneLayout } from "../../lib/nav";
import { LENGTHS, newSession, quickPlan, rememberMode, rememberedMode, usualProfile, type SessionMode } from "../../lib/session";
import type { StudyData } from "../../lib/types";
import { startSessionMusic } from "../FocusMusic";
import { Button, ErrorNote, FIELD, Segmented, cx } from "../ui";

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

/** Two taps to a session; everything else is under Customize. */
export function QuickStart({ study, onStarted }: { study: StudyData | null; onStarted: () => void }) {
  const phone = usePhoneLayout();
  const profiles = useLoad(() => api.profiles(), []);
  const [mode, setMode] = useState<SessionMode>(rememberedMode);
  const [length, setLength] = useState(() => remembered("ft-quick-length", "25"));
  const [subject, setSubject] = useState("");
  const [profileId, setProfileId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const plan = LENGTHS.find((l) => l.id === length) ?? LENGTHS[0];

  // Each mode starts with its usual blocking profile.
  useEffect(() => {
    const list = profiles.data ?? [];
    const usual = list.find((p) => p.name === usualProfile(mode)) ?? list[0];
    setProfileId(usual?.id ?? null);
  }, [profiles.data, mode]);

  const start = async () => {
    setError(null);
    setBusy(true);
    rememberMode(mode);
    remember("ft-quick-length", plan.id);
    try {
      await api.startFocus(quickPlan(mode, plan, profileId, subject));
      startSessionMusic();
      onStarted();
    } catch (e) {
      setError(String(e).replace(/^Error: /, ""));
    } finally {
      setBusy(false);
    }
  };

  const modes = (
    <Segmented<SessionMode>
      value={mode}
      onChange={setMode}
      label="Session type"
      options={[
        { value: "focus", label: "Focus" },
        { value: "study", label: "Study" },
      ]}
    />
  );
  const lengths = <Segmented value={plan.id} onChange={setLength} label="Session length" options={LENGTHS.map((l) => ({ value: l.id, label: l.label }))} />;
  const select = cx(FIELD, "h-9 min-w-0 max-w-full flex-1 basis-40 truncate");

  return (
    <div className={cx("flex w-full min-w-0 flex-1 flex-col gap-3", phone && "[&_button]:min-h-11 [&_select]:h-11")}>
      <ErrorNote error={error} />
      {/* Phones pick the length first, as it's the choice made most. */}
      {phone ? lengths : modes}
      {phone ? modes : lengths}
      <div className="flex flex-wrap gap-2">
        {mode === "study" && (
          <select value={subject} onChange={(e) => setSubject(e.target.value)} className={select} aria-label="Subject">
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
        <select value={profileId ?? 0} onChange={(e) => setProfileId(Number(e.target.value) || null)} className={select} aria-label="Blocks">
          <option value={0}>No blocking</option>
          {profiles.data?.map((p) => (
            <option key={p.id!} value={p.id!}>
              Blocks with {p.name}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-wrap gap-2">
        <div className={cx("min-w-[10rem] flex-1 [&>button]:w-full", phone ? "basis-full [&>button]:h-[52px]" : "[&>button]:h-10")}>
          <Button variant="primary" onClick={start} disabled={busy || !profiles.data}>
            <Play size={14} /> Start {mode === "study" ? "studying" : "focusing"}
          </Button>
        </div>
        <div className="flex-1 sm:flex-none [&>button]:h-10 [&>button]:w-full">
          <Button onClick={() => newSession(mode)} title="Set up a session in full">
            <SlidersHorizontal size={14} /> Customize
          </Button>
        </div>
      </div>
    </div>
  );
}
