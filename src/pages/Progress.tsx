import { useState } from "react";
import { Target, TrendingDown, TrendingUp } from "lucide-react";
import { api } from "../lib/api";
import { useLoad } from "../lib/hooks";
import { dayLabel, fmtDuration, pctChange } from "../lib/format";
import type { WeekReview } from "../lib/types";
import { Button, Card, ErrorNote, PageHeader, cx } from "../components/ui";
import { AchievementGrid } from "../components/progress/AchievementGrid";
import { StreakCard } from "../components/progress/StreakCard";

function Change({ now, before, lowerIsBetter }: { now: number; before: number; lowerIsBetter?: boolean }) {
  const c = pctChange(now, before);
  if (c === null || c === 0) return null;
  const good = lowerIsBetter ? c < 0 : c > 0;
  const Icon = c < 0 ? TrendingDown : TrendingUp;
  return (
    <span className={cx("inline-flex items-center gap-0.5 text-xs", good ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400")}>
      <Icon size={12} />
      {c > 0 ? "+" : ""}
      {c}%
    </span>
  );
}

function ReviewCard({ r, title, onGoal }: { r: WeekReview; title: string; onGoal?: (mins: number | null) => void }) {
  const rows = [
    { label: "On screen", now: r.activeSecs, before: r.prevActiveSecs, lower: true },
    { label: "Productive", now: r.productiveSecs, before: r.prevProductiveSecs, lower: false },
    { label: "Distracting", now: r.distractingSecs, before: r.prevDistractingSecs, lower: true },
  ];
  const goalSecs = r.goalMins === null ? null : r.goalMins * 60;
  return (
    <Card title={title} action={<span className="text-xs text-slate-500">{dayLabel(r.from)} – {dayLabel(r.to)}</span>}>
      <ul className="divide-y divide-slate-100 text-sm dark:divide-slate-800/60">
        {rows.map((x) => (
          <li key={x.label} className="flex items-center gap-2 py-1.5">
            <span className="flex-1 text-slate-600 dark:text-slate-300">{x.label}</span>
            <span className="tabular font-medium">{fmtDuration(x.now)}</span>
            <span className="w-14 text-right">
              <Change now={x.now} before={x.before} lowerIsBetter={x.lower} />
            </span>
          </li>
        ))}
        <li className="flex items-center gap-2 py-1.5">
          <span className="flex-1 text-slate-600 dark:text-slate-300">Focused</span>
          <span className="tabular font-medium">
            {fmtDuration(r.focusSecs)} · {r.focusSessions} session{r.focusSessions === 1 ? "" : "s"}
          </span>
          <span className="w-14" />
        </li>
        {r.urges > 0 && (
          <li className="flex items-center gap-2 py-1.5">
            <span className="flex-1 text-slate-600 dark:text-slate-300">Urges let go</span>
            <span className="tabular font-medium">
              {r.urgesResisted} of {r.urges}
            </span>
            <span className="w-14" />
          </li>
        )}
      </ul>
      {(r.bestDay || r.changes.length > 0) && (
        <div className="mt-3 space-y-1 text-xs text-slate-500">
          {r.bestDay && (
            <p>
              Best day: <b className="text-slate-700 dark:text-slate-200">{dayLabel(r.bestDay[0])}</b>, {fmtDuration(r.bestDay[1])} productive.
            </p>
          )}
          {r.changes[0] && r.changes[0].pct < 0 && (
            <p>
              Biggest cut: <b className="text-slate-700 dark:text-slate-200">{r.changes[0].name}</b> {r.changes[0].pct}% ({fmtDuration(r.changes[0].secs)}).
            </p>
          )}
          {r.changes.length > 0 && r.changes[r.changes.length - 1].pct > 0 && (
            <p>
              Went up: <b className="text-slate-700 dark:text-slate-200">{r.changes[r.changes.length - 1].name}</b> +{r.changes[r.changes.length - 1].pct}%.
            </p>
          )}
        </div>
      )}
      {goalSecs !== null && (
        <div className="mt-3">
          <div className="mb-1 flex items-center gap-2 text-sm">
            <Target size={14} className="text-indigo-500" />
            <span>Goal: distracting time under {fmtDuration(goalSecs)}</span>
            <span className={cx("ml-auto text-xs font-medium", r.distractingSecs <= goalSecs ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400")}>
              {r.distractingSecs <= goalSecs ? (r.partial ? `${fmtDuration(goalSecs - r.distractingSecs)} left` : "Met") : "Over"}
            </span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div
              className={cx("h-full rounded-full", r.distractingSecs <= goalSecs ? "bg-indigo-500" : "bg-rose-500")}
              style={{ width: `${Math.min(100, Math.max(2, goalSecs ? (r.distractingSecs / goalSecs) * 100 : 100))}%` }}
            />
          </div>
        </div>
      )}
      {onGoal && <GoalPicker current={r.goalMins} suggested={r.prevDistractingSecs} onGoal={onGoal} />}
    </Card>
  );
}

/** "Keep distracting time under 6h this week." */
function GoalPicker({ current, suggested, onGoal }: { current: number | null; suggested: number; onGoal: (mins: number | null) => void }) {
  // Suggest 20% less than last week, rounded to half an hour.
  const base = Math.max(30, Math.round((suggested * 0.8) / 1800) * 30);
  const [mins, setMins] = useState(current ?? base);
  const choices = Array.from(new Set([base, 60, 180, 300, 420, 600, 840, mins])).sort((a, b) => a - b);
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 text-sm dark:border-slate-800">
      <span className="text-slate-500">Goal for this week: distracting time under</span>
      <select
        value={mins}
        onChange={(e) => setMins(Number(e.target.value))}
        className="rounded-md border border-slate-200 bg-white px-2 py-1 text-sm dark:border-slate-700 dark:bg-slate-900"
      >
        {choices.map((m) => (
          <option key={m} value={m}>
            {fmtDuration(m * 60)}
            {m === base && suggested > 0 ? " (20% less than last week)" : ""}
          </option>
        ))}
      </select>
      <Button variant="primary" onClick={() => onGoal(mins)}>
        {current === null ? "Set goal" : "Change"}
      </Button>
      {current !== null && <Button onClick={() => onGoal(null)}>Clear</Button>}
    </div>
  );
}

/** #34: streaks, achievements and the weekly review. */
export default function Progress() {
  const { data: p, error, reload } = useLoad(() => api.progress(), []);
  const [goalError, setGoalError] = useState<string | null>(null);
  const setGoal = async (mins: number | null) => {
    if (!p) return;
    setGoalError(null);
    try {
      await api.setWeekGoal(p.thisWeek.from, mins);
      reload();
    } catch (e) {
      setGoalError(String(e));
    }
  };
  return (
    <>
      <PageHeader title="Progress" subtitle="Streaks, your week and achievements, across all your devices." />
      <ErrorNote error={error ?? goalError} />
      {p && (
        <>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            {p.streaks.map((s) => (
              <StreakCard key={s.kind} s={s} />
            ))}
          </div>
          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
            <ReviewCard r={p.thisWeek} title="This week so far" onGoal={setGoal} />
            <ReviewCard r={p.lastWeek} title="Last week" />
          </div>
          <div className="mt-5">
            <AchievementGrid achievements={p.achievements} />
          </div>
        </>
      )}
    </>
  );
}
