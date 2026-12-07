import { api } from "../lib/api";
import { useLoad } from "../lib/hooks";
import { rightNowText, weekBands } from "../lib/guardrails";
import { PageHeader, cx } from "../components/ui";
import { FocusFirstCard } from "../components/FocusFirst";
import { SchedulesCard } from "../components/Schedules";
import { PauseCard } from "../components/Mindful";
import { SolveToUnlockCard } from "../components/SolveToUnlock";
import { ProfileTiles } from "../components/guardrails/ProfileTiles";
import { LimitsCard } from "../components/guardrails/LimitsCard";
import { WeekStrip } from "../components/guardrails/WeekStrip";

/** Guardrails (#121): what gets blocked, and when. Replaces the Blocking and Limits tabs. */
export default function Blocking() {
  // The header and the week strip both read these.
  const ff = useLoad(() => api.focusFirst(), [], 15000);
  const sched = useLoad(() => api.schedules(), [], 30000);
  const now = new Date();
  const on = !!(ff.data?.blocking || sched.data?.active);

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Guardrails"
        subtitle="What gets blocked, and when. Everything here syncs to your other devices."
        actions={
          <span className={cx("flex items-center gap-2 rounded-full px-3.5 py-2 text-[13px]", on ? "bg-focus-soft text-focus-ink" : "bg-sunken text-muted")}>
            <span className={cx("h-2 w-2 shrink-0 rounded-full", on ? "bg-focus" : "bg-muted")} />
            {rightNowText(ff.data, sched.data)}
          </span>
        }
      />
      <WeekStrip
        week={weekBands(sched.data?.schedules ?? [], ff.data, now)}
        today={(now.getDay() + 6) % 7}
        nowHours={now.getHours() + now.getMinutes() / 60}
      />
      <div className="grid grid-cols-1 items-start gap-5 min-[1100px]:grid-cols-12">
        <div className="flex min-w-0 flex-col gap-5 min-[1100px]:col-span-8">
          <ProfileTiles />
          <LimitsCard />
        </div>
        <div className="flex min-w-0 flex-col gap-5 min-[1100px]:col-span-4">
          <SchedulesCard onChange={sched.reload} />
          <FocusFirstCard />
          <SolveToUnlockCard />
          <PauseCard />
        </div>
      </div>
    </div>
  );
}
