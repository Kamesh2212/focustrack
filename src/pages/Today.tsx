import { Search } from "lucide-react";
import { api } from "../lib/api";
import { useLoad } from "../lib/hooks";
import { fmtDuration } from "../lib/format";
import { openPage } from "../lib/nav";
import { openPalette } from "../lib/commands";
import { greeting } from "../lib/today";
import { isPhone, usePlatform } from "../lib/platform";
import type { FocusFirstStatus } from "../lib/types";
import { Card, ErrorNote } from "../components/ui";
import { PageHeader } from "../components/PageHeader";
import { ActiveSession } from "../components/session/ActiveSession";
import { FocusFirstBanner } from "../components/FocusFirst";
import { GoalManager } from "../components/Goals";
import { PhoneAccessBanner } from "../components/PhoneAccess";
import { ScheduleBanner } from "../components/Schedules";
import { QuickNote } from "../components/NotesPanel";
import { InsightList } from "../components/Insights";
import { LimitsWidget } from "../components/limits/LimitsWidget";
import { DayCard } from "../components/today/DayCard";
import { DayRing } from "../components/today/DayRing";
import { QuickStart } from "../components/today/QuickStart";

/** "Jump to anything" and how many devices are in sync. */
function HeaderTools() {
  const phone = isPhone(usePlatform());
  const devices = useLoad(async () => {
    const st = await api.syncStatus();
    return st.signedIn && st.enabled ? (await api.syncDevices()).length : 0;
  }, []);
  return (
    <div className="flex flex-wrap items-center gap-4">
      {!phone && (
        <button
          type="button"
          onClick={openPalette}
          className="flex h-10 min-w-[260px] items-center gap-2 rounded-xl border border-line-strong bg-surface px-4 text-[13px] text-muted hover:text-ink"
        >
          <Search size={16} aria-hidden />
          <span className="flex-1 text-left">Jump to anything</span>
          <kbd className="rounded-md bg-line px-1.5 py-0.5 text-[11px]">Ctrl K</kbd>
        </button>
      )}
      {(devices.data ?? 0) > 1 && (
        <span className="flex items-center gap-2 text-xs text-muted">
          <span className="h-2 w-2 rounded-full bg-ok" aria-hidden />
          {devices.data} devices in sync
        </span>
      )}
    </div>
  );
}

/** Today (#112): start or follow a session, and the day at a glance. */
export default function Today() {
  const { data, error, reload } = useLoad(() => api.focus(), [], 5000);
  const study = useLoad(() => api.study(), [], 60000);
  const focusOnly = useLoad(() => api.focus("focus"), [], 60000);
  const day = useLoad(() => api.dashboard("all"), [], 60000);
  const limits = useLoad(() => api.limits(), [], 60000);
  const insights = useLoad(() => api.insights(), []);
  const ff = useLoad<FocusFirstStatus>(() => api.focusFirst(), [], 30000);
  const refresh = () => {
    reload();
    study.reload();
    focusOnly.reload();
  };
  const active = data?.active ?? null;
  const f = focusOnly.data;
  const st = study.data;
  const ffOn = ff.data && ff.data.config.enabled && ff.data.appliesToday && !ff.data.skippedToday ? ff.data : null;
  const focusedSecs = (f?.todaySecs ?? 0) + (st?.todaySecs ?? 0);
  const pattern = insights.data?.slice(0, 1) ?? [];

  return (
    <>
      <PageHeader
        eyebrow={new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}
        title={greeting(new Date().getHours(), ffOn?.blocking ? ffOn.targetSecs - ffOn.productiveSecs : null, focusedSecs)}
        actions={<HeaderTools />}
        className="mb-5"
      />
      <PhoneAccessBanner />
      <ErrorNote error={error} />
      {!active && (
        <>
          <ScheduleBanner />
          <FocusFirstBanner />
        </>
      )}

      <section aria-label="Focus" className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {active && data ? (
          <div className="lg:col-span-12">
            <ActiveSession f={active} stopPhrase={data.stopPhrase} onChange={refresh} />
          </div>
        ) : (
          <Card className="@container lg:col-span-5">
            <div className="flex flex-col items-center gap-6 @lg:flex-row">
              <DayRing productive={day.data?.productiveSecs ?? 0} distracting={day.data?.distractingSecs ?? 0} target={ffOn?.targetSecs ?? null} />
              <QuickStart study={st} onStarted={refresh} />
            </div>
          </Card>
        )}
        <DayCard
          wide={Boolean(active)}
          d={day.data}
          focused={{ secs: f?.todaySecs ?? 0, note: (f?.streakDays ?? 0) > 1 ? `${f?.todaySessions ?? 0} rounds · ${f?.streakDays}-day streak` : `${f?.todaySessions ?? 0} rounds` }}
          studied={{ secs: st?.todaySecs ?? 0, note: `week ${fmtDuration(st?.weekSecs ?? 0)}` }}
        />
      </section>

      <section aria-label="At a glance" className="mt-5 grid grid-cols-1 items-start gap-5 lg:grid-cols-3">
        <Card title="Goals">
          <GoalManager />
        </Card>
        <LimitsWidget limits={limits.data ?? []} title="Limits today" />
        <Card
          title="Quick note"
          action={
            <button type="button" onClick={() => openPage("notes")} className="text-xs text-focus-ink hover:underline">
              All notes
            </button>
          }
        >
          <QuickNote />
          {pattern.length > 0 && (
            <div className="mt-4 flex flex-col gap-2 border-t border-line pt-3.5">
              <span className="text-xs text-muted">This week&apos;s pattern</span>
              <InsightList insights={pattern} />
              <button type="button" onClick={() => openPage("reports")} className="self-start text-xs text-focus-ink hover:underline">
                See Insights
              </button>
            </div>
          )}
        </Card>
      </section>
    </>
  );
}
