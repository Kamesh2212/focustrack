import { useState } from "react";
import { api } from "../lib/api";
import { useLoad } from "../lib/hooks";
import { usePhoneLayout } from "../lib/nav";
import { ErrorNote, cx } from "../components/ui";
import { PageHeader } from "../components/PageHeader";
import { AchievementGrid } from "../components/progress/AchievementGrid";
import { StreakCard } from "../components/progress/StreakCard";
import { UrgeCard } from "../components/progress/UrgeCard";
import { WeekCard } from "../components/progress/WeekCard";

/** #34, #123: streaks, the week's review and goal, urges, and achievements. */
export default function Progress() {
  const phone = usePhoneLayout();
  const gap = phone ? "gap-3" : "gap-5";
  const { data: p, error, reload } = useLoad(() => api.progress(), []);
  const [goalError, setGoalError] = useState<string | null>(null);
  const [showingLast, setShowingLast] = useState(false);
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
      <PageHeader
        title="Progress"
        subtitle={phone ? undefined : "Streaks, your week and achievements, across all your devices."}
        className={phone ? "mb-3" : undefined}
      />
      <ErrorNote error={error ?? goalError} />
      {p && (
        <div className={cx("flex flex-col", gap)}>
          <div className={cx("grid grid-cols-1 sm:grid-cols-2", gap)}>
            {p.streaks.map((s) => (
              <StreakCard key={s.kind} s={s} />
            ))}
          </div>
          <WeekCard
            r={showingLast ? p.lastWeek : p.thisWeek}
            showingLast={showingLast}
            onToggle={() => setShowingLast((x) => !x)}
            onGoal={showingLast ? undefined : setGoal}
          />
          <UrgeCard from={p.thisWeek.from} to={p.thisWeek.to} />
          <AchievementGrid achievements={p.achievements} />
        </div>
      )}
    </>
  );
}
