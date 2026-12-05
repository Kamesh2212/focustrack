import { useState } from "react";
import { api } from "../lib/api";
import { useLoad } from "../lib/hooks";
import type { UnlockConfig } from "../lib/types";
import { isPhone, usePlatform } from "../lib/platform";
import { Button, Card, ErrorNote, Toggle, cx } from "./ui";

const PHRASE = "I want to give up";
const LEVELS = [
  ["easy", "Easy"],
  ["medium", "Medium"],
  ["hard", "Hard"],
] as const;

/** Solve a LeetCode problem to open something Focus first blocks. Computers only. */
export function SolveToUnlockCard() {
  const platform = usePlatform();
  const { data: s, reload } = useLoad(() => api.unlock(), [], 15000);
  const tracks = useLoad(() => api.challenges(), []);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<UnlockConfig | null>(null);
  const [phrase, setPhrase] = useState("");
  const field = "rounded-md border border-slate-200 bg-white px-2 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900";
  if (!s || platform === null || isPhone(platform)) return null;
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
    <Card title="Solve to unlock">
      <div className="flex flex-wrap items-start justify-between gap-3 text-sm">
        <p className="max-w-xl text-slate-600 dark:text-slate-300">
          Opening something Focus first blocks gives you a LeetCode problem instead. Solve it within 20 minutes and that one app or site opens
          for 10 minutes. On this computer only; usage limits, schedules and focus sessions stay as they are.
        </p>
        <Toggle label="Solve to unlock" checked={c.enabled} onChange={(enabled) => save({ ...c, enabled })} />
      </div>
      <ErrorNote error={error} />
      {c.enabled && (
        <>
          <fieldset className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm">
            <legend className="sr-only">Difficulty</legend>
            <span className="text-slate-500">Problems:</span>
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
          <p className={cx("mt-3 text-sm", s.checker ? "text-slate-500" : "text-amber-700 dark:text-amber-400")}>
            {s.checker
              ? s.reason ?? `${s.left} unlock${s.left === 1 ? "" : "s"} left today.`
              : !s.extension
                ? "Not ready: no FocusTrack browser extension is connected. Open your browser with the extension installed; if its icon shows a red !, pair it in Settings → Website tracking."
                : "Not ready: the extension isn't allowed to check LeetCode results yet. Open a problem on leetcode.com, click the FocusTrack extension and choose Let FocusTrack check my results."}
          </p>
        </>
      )}
      {pending && (
        <div className="mt-3 rounded-lg border border-slate-200 p-3 text-sm dark:border-slate-700">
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
    </Card>
  );
}
