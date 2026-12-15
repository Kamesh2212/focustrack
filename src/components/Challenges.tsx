import { useState } from "react";
import { CheckCircle2, ExternalLink, Flag, Play, Shuffle, XCircle } from "lucide-react";
import { api } from "../lib/api";
import { useLoad, useNow } from "../lib/hooks";
import { clock, countdown, dayLabel, fmtDuration, tsMs } from "../lib/format";
import type { Challenge, ChallengeData } from "../lib/types";
import { Button, Card, ErrorNote, FIELD, Segmented, cx } from "./ui";

/** Under this, the time left turns red. */
export const TIME_LOW_SECS = 5 * 60;
/** Seconds left on a running challenge at `nowMs`. */
export const challengeSecsLeft = (c: Challenge, nowMs: number) =>
  Math.max(0, Math.round((tsMs(c.start) + c.limitMins * 60_000 - nowMs) / 1000));
export const DIFFICULTY: Record<string, string> = {
  easy: "text-ok-ink",
  medium: "text-distraction-ink",
  hard: "text-rose-500 dark:text-rose-400",
};
export const OUTCOME: Record<string, string> = { accepted: "Accepted", not_accepted: "Not accepted", timed_out: "Timed out", given_up: "Given up" };
const LIMITS = [15, 20, 30, 45, 60, 90];
/** Finished challenges shown before "Show all". */
const RECENT = 3;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const took = (c: Challenge) => (c.end ? (tsMs(c.end) - tsMs(c.start)) / 1000 : 0);

/** Runs an action, keeps its error, and calls `after` when it worked. */
function useRun(after: () => void) {
  const [error, setError] = useState<string | null>(null);
  const run = async (action: () => Promise<unknown>, done = true) => {
    setError(null);
    try {
      await action();
      if (done) after();
    } catch (e) {
      setError(String(e).replace(/^Error: /, ""));
    }
  };
  return { error, run };
}

function Running({ c, onDone }: { c: Challenge; onDone: () => void }) {
  const now = useNow(1000);
  const { error, run } = useRun(onDone);
  const left = challengeSecsLeft(c, now);
  return (
    <div className="flex flex-col gap-3 rounded-2xl bg-sunken p-4">
      <ErrorNote error={error} />
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="font-display text-lg font-semibold">{c.title}</div>
          <div className="text-xs text-muted">
            <span className={DIFFICULTY[c.difficulty]}>{cap(c.difficulty)}</span> · {c.topics.join(", ")}
          </div>
        </div>
        <div role="timer" aria-label="Time left" className={cx("tabular font-display text-4xl font-semibold", left < TIME_LOW_SECS && "text-rose-500 dark:text-rose-400")}>
          {countdown(left)}
        </div>
      </div>
      <p className="text-xs leading-relaxed text-muted">
        {c.unlock
          ? `Solve and submit it on LeetCode. When it's accepted, ${c.unlock.name} opens for 10 minutes.`
          : "Solve and submit it on LeetCode. With the extension allowed there, an accepted result is recorded and verified by itself; otherwise say how it went."}
        {c.last && <span className="ml-1 font-medium text-ink">Last result: {c.last}.</span>}
      </p>
      <div className="flex flex-wrap gap-2">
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
        <Button title="Swap problem (the timer goes on)" onClick={() => run(async () => api.openUrl((await api.swapChallenge(c.id)).url))}>
          <Shuffle size={14} /> Swap problem
        </Button>
        <Button onClick={() => run(() => api.finishChallenge(c.id, "given_up"))}>
          <Flag size={14} /> Give up
        </Button>
      </div>
    </div>
  );
}

function Browse({ track, difficulty, topic, onStart }: { track: string; difficulty: string; topic: string; onStart: (id: string) => void }) {
  const [text, setText] = useState("");
  const [link, setLink] = useState("");
  const [level, setLevel] = useState("medium");
  const { data, reload } = useLoad(() => api.findProblems({ track, difficulties: difficulty ? [difficulty] : [], topic }, text), [track, difficulty, topic, text]);
  const { error, run } = useRun(() => {
    setLink("");
    reload();
  });
  return (
    <div className="flex flex-col gap-2">
      <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Search by title" className={cx(FIELD, "w-full")} aria-label="Search problems" />
      <ul className="flex max-h-80 flex-col gap-1.5 overflow-y-auto">
        {data?.items.map((i) => (
          <li key={i.id} className="flex items-center gap-3 rounded-xl bg-sunken px-3 py-2 text-[13px]">
            {i.solved ? <CheckCircle2 size={15} className="shrink-0 text-ok-ink" aria-label="Solved" /> : <span className="w-[15px] shrink-0" />}
            <div className="min-w-0 flex-1">
              <div className="truncate font-medium">{i.title}</div>
              <div className="truncate text-xs text-muted">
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
      {data && data.total > data.items.length && <p className="text-xs text-muted">The first {data.items.length} of {data.total}. Search to narrow it down.</p>}
      <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
        <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="Add your own: paste a LeetCode link" className={cx(FIELD, "min-w-0 flex-1")} aria-label="LeetCode link" />
        <select value={level} onChange={(e) => setLevel(e.target.value)} className={FIELD} aria-label="Its difficulty">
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
  const [limit, setLimit] = useState("30");
  const [browse, setBrowse] = useState(false);
  const { error, run } = useRun(() => {});
  const track = d.tracks.find((t) => t.id === trackId) ?? d.tracks[0];
  const start = (item: string | null) =>
    run(async () => {
      const c = await api.startChallenge({ track: track.id, item, difficulties: difficulty ? [difficulty] : [], topic: topic || null, limitMins: Number(limit) });
      onStarted();
      await api.openUrl(c.url);
    });
  return (
    <div className="flex flex-col gap-3">
      <ErrorNote error={error} />
      {d.tracks.length > 1 && <Segmented label="Problem list" value={trackId} onChange={setTrackId} options={d.tracks.map((t) => ({ value: t.id, label: t.name }))} />}
      <div className="flex flex-wrap items-center gap-2">
        <Segmented
          label="Difficulty"
          value={difficulty}
          onChange={setDifficulty}
          options={[
            { value: "", label: "Any" },
            { value: "easy", label: "Easy" },
            { value: "medium", label: "Medium" },
            { value: "hard", label: "Hard" },
          ]}
        />
        <span className="hidden h-5 w-px bg-line-strong sm:block" aria-hidden />
        <select value={topic} onChange={(e) => setTopic(e.target.value)} className={cx(FIELD, "h-8 rounded-full text-xs")} aria-label="Topic">
          <option value="">Any topic</option>
          {track.topics.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <span className="hidden h-5 w-px bg-line-strong sm:block" aria-hidden />
        <Segmented label="Time limit" value={limit} onChange={setLimit} options={LIMITS.map((m) => ({ value: String(m), label: `${m}m` }))} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" onClick={() => start(null)}>
          <Shuffle size={14} /> Random challenge
        </Button>
        <Button onClick={() => setBrowse(!browse)}>{browse ? "Hide the list" : `Browse ${track.count.toLocaleString()} problems`}</Button>
      </div>
      {browse && <Browse track={track.id} difficulty={difficulty} topic={topic} onStart={start} />}
    </div>
  );
}

function Results({ list }: { list: Challenge[] }) {
  const [all, setAll] = useState(false);
  if (list.length === 0) return <p className="text-xs text-muted">Your finished challenges show up here.</p>;
  return (
    <>
      <ul className="flex max-h-96 flex-col gap-1.5 overflow-y-auto">
        {(all ? list : list.slice(0, RECENT)).map((c) => (
          <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl bg-sunken px-3 py-3 text-[13px]">
            <span className="min-w-0 flex-1 basis-48 sm:truncate">
              {c.title}{" "}
              <span className="text-muted">
                · <span className={DIFFICULTY[c.difficulty]}>{cap(c.difficulty)}</span> · {dayLabel(c.start.slice(0, 10))} {clock(c.start)}
                {c.end && ` · ${fmtDuration(took(c))} of ${c.limitMins}m`}
              </span>
            </span>
            <span className={cx("shrink-0 text-xs", c.outcome === "accepted" ? "text-ok-ink" : "text-muted")}>
              {OUTCOME[c.outcome] ?? c.outcome}
              {(c.outcome === "accepted" || c.outcome === "not_accepted") && (c.verified ? " · verified" : " · unverified")}
            </span>
          </li>
        ))}
      </ul>
      {list.length > RECENT && (
        <button type="button" onClick={() => setAll(!all)} className="self-start text-xs text-focus-ink hover:underline">
          {all ? "Show fewer" : `Show all ${list.length} results`}
        </button>
      )}
    </>
  );
}

/** Timed LeetCode challenges (#107), as one card on Study (#115). Computers only. */
export function Challenges({ onChange }: { onChange: () => void }) {
  const { data: d, error, reload } = useLoad(() => api.challenges(), [], 10000);
  const refresh = () => {
    reload();
    onChange();
  };
  const accepted = d?.history.filter((c) => c.outcome === "accepted") ?? [];
  const avg = accepted.length ? fmtDuration(accepted.reduce((n, c) => n + took(c), 0) / accepted.length) : null;
  return (
    <Card
      title="LeetCode challenge"
      action={
        d && (
          <span className="text-xs text-muted">
            {d.history.length} done · {accepted.length} accepted{avg && ` · avg ${avg}`}
          </span>
        )
      }
    >
      <ErrorNote error={error} />
      {d && (
        <div className="flex flex-col gap-4">
          {d.active ? <Running c={d.active} onDone={refresh} /> : <Start d={d} onStarted={refresh} />}
          <Results list={d.history} />
        </div>
      )}
    </Card>
  );
}
