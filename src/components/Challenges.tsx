import { useState } from "react";
import { CheckCircle2, Clock, ExternalLink, Flag, Play, Shuffle, XCircle } from "lucide-react";
import { api } from "../lib/api";
import { useLoad, useNow } from "../lib/hooks";
import { clock, countdown, dayLabel, fmtDuration, tsMs } from "../lib/format";
import type { Challenge, ChallengeData } from "../lib/types";
import { Button, Card, Empty, ErrorNote, Segmented, cx } from "./ui";
import { Numbers } from "./Numbers";

const field = "rounded-md border border-slate-200 bg-white px-2 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900";
/** Under this, the time left turns red. */
export const TIME_LOW_SECS = 5 * 60;
/** Seconds left on a running challenge at `nowMs`. */
export const challengeSecsLeft = (c: Challenge, nowMs: number) =>
  Math.max(0, Math.round((tsMs(c.start) + c.limitMins * 60_000 - nowMs) / 1000));
export const DIFFICULTY: Record<string, string> = {
  easy: "text-emerald-600 dark:text-emerald-400",
  medium: "text-amber-600 dark:text-amber-400",
  hard: "text-rose-600 dark:text-rose-400",
};
const OUTCOME: Record<string, string> = { accepted: "Accepted", not_accepted: "Not accepted", timed_out: "Timed out", given_up: "Given up" };
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function Running({ c, onDone }: { c: Challenge; onDone: () => void }) {
  const now = useNow(1000);
  const [error, setError] = useState<string | null>(null);
  const left = challengeSecsLeft(c, now);
  const run = async (action: () => Promise<unknown>, done = true) => {
    setError(null);
    try {
      await action();
      if (done) onDone();
    } catch (e) {
      setError(String(e).replace(/^Error: /, ""));
    }
  };
  return (
    <Card title="Challenge">
      <ErrorNote error={error} />
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="text-lg font-semibold">{c.title}</div>
          <div className="text-sm text-slate-500">
            <span className={DIFFICULTY[c.difficulty]}>{cap(c.difficulty)}</span> · {c.topics.join(", ")}
          </div>
        </div>
        <div className={cx("tabular text-4xl font-semibold", left < TIME_LOW_SECS && "text-rose-600 dark:text-rose-400")}>{countdown(left)}</div>
      </div>
      <p className="mt-3 text-sm text-slate-500">
        {c.unlock
          ? `Solve and submit it on LeetCode. When it's accepted, ${c.unlock.name} opens for 10 minutes.`
          : "Solve and submit it on LeetCode. With the extension allowed there, an accepted result is recorded and verified by itself; otherwise say how it went."}
        {c.last && <span className="ml-1 font-medium text-slate-700 dark:text-slate-200">Last result: {c.last}.</span>}
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button onClick={() => run(() => api.openUrl(c.url), false)}>
          <ExternalLink size={14} /> Open the problem
        </Button>
        {!c.unlock && (
          <>
            <Button variant="primary" onClick={() => run(() => api.finishChallenge(c.id, "accepted"))}>
              <CheckCircle2 size={14} /> Accepted
            </Button>
            <Button onClick={() => run(() => api.finishChallenge(c.id, "not_accepted"))}>
              <XCircle size={14} /> Not accepted
            </Button>
          </>
        )}
        <Button title="The timer goes on" onClick={() => run(async () => api.openUrl((await api.swapChallenge(c.id)).url))}>
          <Shuffle size={14} /> Swap problem
        </Button>
        <Button onClick={() => run(() => api.finishChallenge(c.id, "given_up"))}>
          <Flag size={14} /> Give up
        </Button>
      </div>
    </Card>
  );
}

function Browse({ track, difficulty, topic, onStart }: { track: string; difficulty: string; topic: string; onStart: (id: string) => void }) {
  const [text, setText] = useState("");
  const [link, setLink] = useState("");
  const [level, setLevel] = useState("medium");
  const [error, setError] = useState<string | null>(null);
  const { data, reload } = useLoad(() => api.findProblems({ track, difficulties: difficulty ? [difficulty] : [], topic }, text), [track, difficulty, topic, text]);
  const run = async (action: () => Promise<unknown>) => {
    setError(null);
    try {
      await action();
      setLink("");
      reload();
    } catch (e) {
      setError(String(e).replace(/^Error: /, ""));
    }
  };
  return (
    <div className="space-y-2">
      <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Search by title" className={cx(field, "w-full")} aria-label="Search problems" />
      <ul className="max-h-80 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800/60">
        {data?.items.map((i) => (
          <li key={i.id} className="flex items-center gap-3 py-2 text-sm">
            {i.solved ? <CheckCircle2 size={15} className="shrink-0 text-emerald-500" aria-label="Solved" /> : <span className="w-[15px] shrink-0" />}
            <div className="min-w-0 flex-1">
              <div className="truncate font-medium">{i.title}</div>
              <div className="truncate text-xs text-slate-500">
                <span className={DIFFICULTY[i.difficulty]}>{cap(i.difficulty)}</span>
                {i.topics.length > 0 && ` · ${i.topics.join(", ")}`}
                {i.own && " · added by you"}
                {i.attempts > 0 && ` · tried ${i.attempts}×`}
              </div>
            </div>
            {i.own && <Button onClick={() => run(() => api.removeProblem(i.id))}>Remove</Button>}
            <Button onClick={() => onStart(i.id)}>
              <Play size={13} /> Start
            </Button>
          </li>
        ))}
      </ul>
      {data && data.total > data.items.length && <p className="text-xs text-slate-500">The first {data.items.length} of {data.total}. Search to narrow it down.</p>}
      <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 text-sm dark:border-slate-800">
        <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="Add your own: paste a LeetCode link" className={cx(field, "min-w-0 flex-1")} aria-label="LeetCode link" />
        <select value={level} onChange={(e) => setLevel(e.target.value)} className={field} aria-label="Its difficulty">
          {["easy", "medium", "hard"].map((x) => (
            <option key={x} value={x}>
              {cap(x)}
            </option>
          ))}
        </select>
        <Button disabled={!link.trim()} onClick={() => run(() => api.addProblem(link, level))}>
          Add
        </Button>
      </div>
      <ErrorNote error={error} />
    </div>
  );
}

function Start({ d, onStarted }: { d: ChallengeData; onStarted: () => void }) {
  const [trackId, setTrackId] = useState(d.tracks[0].id);
  const [difficulty, setDifficulty] = useState("");
  const [topic, setTopic] = useState("");
  const [limitMins, setLimitMins] = useState(30);
  const [browse, setBrowse] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const track = d.tracks.find((t) => t.id === trackId) ?? d.tracks[0];
  const start = async (item: string | null) => {
    setError(null);
    try {
      const c = await api.startChallenge({ track: track.id, item, difficulties: difficulty ? [difficulty] : [], topic: topic || null, limitMins });
      onStarted();
      await api.openUrl(c.url);
    } catch (e) {
      setError(String(e).replace(/^Error: /, ""));
    }
  };
  return (
    <Card title={`${track.name} challenge`}>
      <ErrorNote error={error} />
      <div className="space-y-3">
        {d.tracks.length > 1 && <Segmented value={trackId} onChange={setTrackId} options={d.tracks.map((t) => ({ value: t.id, label: t.name }))} />}
        <div className="overflow-x-auto">
          <Segmented
            value={difficulty}
            onChange={setDifficulty}
            options={[
              { value: "", label: "Any" },
              { value: "easy", label: "Easy" },
              { value: "medium", label: "Medium" },
              { value: "hard", label: "Hard" },
            ]}
          />
        </div>
        <div className="flex flex-wrap gap-2 text-sm">
          <select value={topic} onChange={(e) => setTopic(e.target.value)} className={field} aria-label="Topic">
            <option value="">Any topic</option>
            {track.topics.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <select value={limitMins} onChange={(e) => setLimitMins(Number(e.target.value))} className={field} aria-label="Time limit">
            {[15, 20, 30, 45, 60, 90].map((m) => (
              <option key={m} value={m}>
                {m} minutes
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="primary" onClick={() => start(null)}>
            <Shuffle size={14} /> Random challenge
          </Button>
          <Button onClick={() => setBrowse(!browse)}>{browse ? "Hide the list" : `Browse the list (${track.count.toLocaleString()})`}</Button>
        </div>
        {browse && <Browse track={track.id} difficulty={difficulty} topic={topic} onStart={start} />}
      </div>
    </Card>
  );
}

/** Timed LeetCode challenges (#107). Computers only. */
export function Challenges({ onChange }: { onChange: () => void }) {
  const { data: d, error, reload } = useLoad(() => api.challenges(), [], 10000);
  const refresh = () => {
    reload();
    onChange();
  };
  if (!d) return <ErrorNote error={error} />;
  const accepted = d.history.filter((c) => c.outcome === "accepted");
  const times = accepted.map((c) => (c.end ? (tsMs(c.end) - tsMs(c.start)) / 1000 : 0));
  return (
    <div className="grid grid-cols-1 gap-4">
      <ErrorNote error={error} />
      {d.active ? <Running c={d.active} onDone={refresh} /> : <Start d={d} onStarted={refresh} />}
      <Numbers
        items={[
          { label: "Challenges", value: d.history.length },
          { label: "Accepted", value: accepted.length },
          { label: "Average time", value: times.length ? fmtDuration(times.reduce((a, b) => a + b, 0) / times.length) : "—" },
        ]}
      />
      <Card title="Results">
        {d.history.length === 0 ? (
          <Empty>Your finished challenges show up here.</Empty>
        ) : (
          <ul className="max-h-96 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800/60">
            {d.history.map((c) => (
              <li key={c.id} className="flex items-center gap-3 py-2 text-sm">
                <Clock size={15} className="shrink-0 text-slate-400" />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{c.title}</div>
                  <div className="truncate text-xs text-slate-500">
                    <span className={DIFFICULTY[c.difficulty]}>{cap(c.difficulty)}</span> · {dayLabel(c.start.slice(0, 10))} {clock(c.start)}
                    {c.end && ` · ${fmtDuration((tsMs(c.end) - tsMs(c.start)) / 1000)} of ${c.limitMins}m`}
                  </div>
                </div>
                <div className="text-right">
                  <div className={cx(c.outcome === "accepted" && "text-emerald-600 dark:text-emerald-400")}>{OUTCOME[c.outcome] ?? c.outcome}</div>
                  {(c.outcome === "accepted" || c.outcome === "not_accepted") && <div className="text-xs text-slate-500">{c.verified ? "Verified" : "Unverified"}</div>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
