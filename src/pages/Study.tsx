import { Play } from "lucide-react";
import { api } from "../lib/api";
import { useLoad } from "../lib/hooks";
import { newSession } from "../lib/session";
import { usePhoneLayout } from "../lib/nav";
import { streakText } from "../lib/study";
import { fmtDuration } from "../lib/format";
import { Card, ErrorNote, cx } from "../components/ui";
import { PageHeader } from "../components/PageHeader";
import { RunningBanner } from "../components/session/ActiveSession";
import { Challenges } from "../components/Challenges";
import { ChallengeResults } from "../components/study/ChallengeResults";
import { ManualTime } from "../components/study/ManualTime";
import { RecentSessions } from "../components/study/RecentSessions";
import { Resources } from "../components/study/Links";
import { Subjects } from "../components/study/Subjects";
import { Tasks } from "../components/study/Tasks";
import { TwoWeeks } from "../components/study/TwoWeeks";

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div title={hint}>
      <p className="text-xs text-muted">{label}</p>
      <p className="tabular mt-0.5 font-display text-[22px] font-semibold">{value}</p>
    </div>
  );
}

/** Subjects, tasks, challenges and study time on one page (#115). */
export default function Study() {
  const { data, error } = useLoad(() => api.focus("study"), [], 5000);
  const study = useLoad(() => api.study(), [], 30000);
  const apps = useLoad(() => api.studyTime(), [], 60000);
  const phone = usePhoneLayout();
  const d = study.data;
  const streak = d?.streakDays ?? 0;

  const start = !data?.active && (
    <button
      type="button"
      onClick={() => newSession("study")}
      className={cx("inline-flex items-center gap-2 rounded-xl bg-focus px-5 text-sm font-semibold text-on-focus hover:brightness-110", phone ? "h-[52px] justify-center" : "h-11")}
    >
      <Play size={15} /> Start studying
    </button>
  );
  const totals = (
    <>
      <Stat label="Today" value={fmtDuration(d?.todaySecs ?? 0)} />
      <Stat label="This week" value={fmtDuration(d?.weekSecs ?? 0)} />
    </>
  );
  const recent = <RecentSessions history={data?.history ?? []} appSecs={apps.data?.[0] ?? 0} />;

  return (
    <>
      <PageHeader
        title="Study"
        className={phone ? "mb-3" : "mb-5"}
        rowClassName={phone ? "flex-col gap-2" : "items-center gap-x-8 gap-y-4"}
        titleClassName="flex-1 basis-full sm:basis-48"
        eyebrow={phone && d ? streakText(streak, d.bestStreak) : undefined}
        controls={
          phone ? (
            <>
              <div className="grid grid-cols-2 gap-2">
                <Card compact>
                  <Stat label="Today" value={fmtDuration(d?.todaySecs ?? 0)} />
                </Card>
                <Card compact>
                  <Stat label="This week" value={fmtDuration(d?.weekSecs ?? 0)} />
                </Card>
              </div>
              {start}
            </>
          ) : (
            <>
              {totals}
              <Stat label="Streak" value={`${streak} ${streak === 1 ? "day" : "days"}`} hint={`10 minutes a day · best ${d?.bestStreak ?? 0}`} />
              {start}
            </>
          )
        }
      />
      <ErrorNote error={error ?? study.error} />
      {data?.active && (
        <div className={phone ? "mb-3" : "mb-5"}>
          <RunningBanner f={data.active} />
        </div>
      )}

      {d &&
        (phone ? (
          <div className="flex min-w-0 flex-col gap-3">
            <Subjects d={d} reload={study.reload} />
            <Tasks d={d} reload={study.reload} />
            <ChallengeResults />
            <TwoWeeks d={d} />
            <Card compact>
              <ManualTime d={d} reload={study.reload} />
              <Resources />
            </Card>
            {recent}
          </div>
        ) : (
          <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
            <div className="flex min-w-0 flex-col gap-5 lg:col-span-7">
              <Subjects d={d} reload={study.reload} />
              <Tasks d={d} reload={study.reload} />
              <Challenges onChange={study.reload} />
            </div>
            <div className="flex min-w-0 flex-col gap-5 lg:col-span-5">
              <TwoWeeks d={d} />
              <ManualTime d={d} reload={study.reload} />
              <Resources />
              {recent}
            </div>
          </div>
        ))}
    </>
  );
}
