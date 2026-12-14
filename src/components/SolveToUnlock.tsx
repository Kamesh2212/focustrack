import { useState } from "react";
import { api } from "../lib/api";
import { useLoad } from "../lib/hooks";
import type { UnlockConfig } from "../lib/types";
import { isPhone, usePlatform } from "../lib/platform";
import { Button, ErrorNote, FIELD, cx } from "./ui";
import { RuleHead } from "./guardrails/RuleHead";

const PHRASE = "I want to give up";
const LEVELS = [
  ["easy", "Easy"],
  ["medium", "Medium"],
  ["hard", "Hard"],
] as const;

/** Solve a LeetCode problem to open something Focus first blocks. Set up on computers; phones only say so. */
export function SolveToUnlockRule() {
  const platform = usePlatform();
  const { data: s, reload } = useLoad(() => api.unlock(), [], 15000);
  const tracks = useLoad(() => api.challenges(), []);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<UnlockConfig | null>(null);
  const [phrase, setPhrase] = useState("");
  const field = cx(FIELD, "max-w-full");
  if (platform === null) return null;
  if (isPhone(platform))
    return (
      <div>
        <h3 className="text-sm font-medium">Solve to unlock</h3>
        <p className="mt-1 text-xs text-muted">Set on your computer</p>
      </div>
    );
  if (!s) return null;
  const c = s.config;
  const save = async (config: UnlockConfig, said?: string) => {
    setError(null);
    try {
      await api.setUnlock(config, said);
      setPending(null);
      reload();
    } catch (e) {
      const msg = String(e).replace(/^Error: /, "");
      if (msg.includes(PHRASE) && said === undefined) {
        setPending(config);
        setPhrase("");
      } else setError(msg);
    }
  };
  return (
    <div className="flex flex-col gap-2">
      <RuleHead title="Solve to unlock" checked={c.enabled} onChange={(enabled) => save({ ...c, enabled })}>
        Something Focus first blocks? Solve a LeetCode problem in 20 min and it opens for 10.
      </RuleHead>
      <ErrorNote error={error} />
      {c.enabled && (
        <>
          <fieldset className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm">
            <legend className="sr-only">Difficulty</legend>
            <span className="text-muted">Problems:</span>
            {LEVELS.map(([level, label]) => {
              const on = c.difficulties.includes(level);
              const last = on && c.difficulties.length === 1;
              return (
                <label key={level} className="flex items-center gap-1.5" title={last ? "Keep at least one" : undefined}>
                  <input
                    type="checkbox"
                    checked={on}
                    disabled={last}
                    onChange={() => save({ ...c, difficulties: on ? c.difficulties.filter((d) => d !== level) : [...c.difficulties, level] })}
                  />
                  {label}
                </label>
              );
            })}
          </fieldset>
          <div className="mt-2 flex flex-wrap gap-2 text-sm">
            <select value={c.topic} onChange={(e) => save({ ...c, topic: e.target.value })} className={field} aria-label="Topic">
              <option value="">Any topic</option>
              {tracks.data?.tracks[0]?.topics.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
            <select value={c.perDay} onChange={(e) => save({ ...c, perDay: Number(e.target.value) })} className={field} aria-label="Unlocks a day">
              {[1, 2, 3, 5, 10].map((n) => (
                <option key={n} value={n}>
                  {n} a day
                </option>
              ))}
            </select>
          </div>
          <p className={cx("text-xs", s.checker ? "text-muted" : "text-distraction-ink")}>
            {s.checker
              ? s.reason ?? `${s.left} unlock${s.left === 1 ? "" : "s"} left today.`
              : !s.extension
                ? "Not ready: no FocusTrack browser extension is connected. Open your browser with the extension installed; if its icon shows a red !, pair it in Settings → Website tracking."
                : "Not ready: the extension isn't allowed to check LeetCode results yet. Open a problem on leetcode.com, click the FocusTrack extension and choose Let FocusTrack check my results."}
          </p>
        </>
      )}
      {pending && (
        <div className="rounded-2xl border border-line-strong bg-sunken p-3 text-sm">
          <p className="mb-2">
            Focus first is blocking now. Type <b>{PHRASE}</b> to change this.
          </p>
          <input value={phrase} onChange={(e) => setPhrase(e.target.value)} className={cx(field, "mb-2 w-full")} aria-label="Confirmation phrase" autoFocus />
          <div className="flex gap-2">
            <Button variant="danger" disabled={phrase.trim().toLowerCase() !== PHRASE.toLowerCase()} onClick={() => save(pending, phrase)}>
              Confirm
            </Button>
            <Button onClick={() => setPending(null)}>Keep it</Button>
          </div>
        </div>
      )}
    </div>
  );
}
