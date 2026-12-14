import { Search } from "lucide-react";
import { api } from "../lib/api";
import { useLoad } from "../lib/hooks";
import { fmtDuration } from "../lib/format";
import { openPage, usePhoneLayout } from "../lib/nav";
import { openPalette } from "../lib/commands";
import { greeting } from "../lib/today";
import { isPhone, usePlatform } from "../lib/platform";
import type { FocusFirstStatus } from "../lib/types";
import { Card, ErrorNote, cx } from "../components/ui";
import { PageHeader } from "../components/PageHeader";
import { ActiveSession } from "../components/session/ActiveSession";
import { FocusFirstBanner } from "../components/FocusFirst";
import { GoalManager } from "../components/Goals";
import { PhoneAccessBanner } from "../components/phone/PhoneAccessBanner";
import { ScheduleBanner } from "../components/Schedules";
import { QuickNote } from "../components/NotesPanel";
import { InsightList } from "../components/Insights";
import { LimitsWidget } from "../components/limits/LimitsWidget";
import { DayCard } from "../components/today/DayCard";
import { DayRing } from "../components/today/DayRing";
import { QuickStart } from "../components/today/QuickStart";
import { WeekBars } from "../components/today/WeekBars";

/** "Jump to anything" and how many devices are in sync. */
function HeaderTools() {
  const phone = isPhone(usePlatform());
  const devices = useLoad(async () => {
    const st = await api.syncStatus();
    return st.signedIn && st.enabled ? (await api.syncDevices()).length : 0;
  }, []);
  return (
    <div className={cx("flex flex-wrap items-center", phone ? "gap-3" : "gap-4")}>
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
        <span className={cx("flex items-center gap-2 text-xs text-muted", phone && "whitespace-nowrap rounded-full bg-surface px-2.5 py-1.5")}>
          <span className="h-2 w-2 rounded-full bg-ok" aria-hidden />
          {devices.data} devices{phone ? <span className="sr-only"> in sync</span> : " in sync"}
        </span>
      )}
      {phone && (
        <button
          type="button"
          onClick={openPalette}
          aria-label="Jump to anything"
          className="flex size-11 shrink-0 items-center justify-center rounded-[14px] border border-line-strong text-muted"
        >
          <Search size={20} aria-hidden />
        </button>
      )}
    </div>
  );
}

/** Today (#112): start or follow a session, and the day at a glance. */
export default function Today() {
  const phone = usePhoneLayout();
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
  const insightsLink = (
    <button type="button" onClick={() => openPage("reports")} className={cx("self-start text-xs text-focus-ink hover:underline", phone && "min-h-11")}>
      See Insights
    </button>
  );
  // One column of tighter cards with finger-sized header links.
  const phoneCards = phone && "gap-3 [&>section]:p-4 [&_header_button]:min-h-11 [&_header]:mb-2";
  const date = new Date().toLocaleDateString(undefined, phone ? { weekday: "short", day: "numeric", month: "short" } : { weekday: "long", day: "numeric", month: "long" });

  return (
    <>
      <PageHeader
        eyebrow={date}
        title={phone ? "Today" : greeting(new Date().getHours(), ffOn?.blocking ? ffOn.targetSecs - ffOn.productiveSecs : null, focusedSecs)}
        actions={<HeaderTools />}
        className={phone ? "mb-3" : "mb-5"}
      />
      <PhoneAccessBanner />
      <ErrorNote error={error} />
      {!active && (
        <>
          <ScheduleBanner />
          <FocusFirstBanner />
        </>
      )}

      <section aria-label="Focus" className={cx("grid grid-cols-1 gap-5 lg:grid-cols-12", phoneCards)}>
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

      <section aria-label="At a glance" className={cx("grid grid-cols-1 items-start gap-5 lg:grid-cols-3", phone ? "mt-3" : "mt-5", phoneCards)}>
        <Card title="Goals">
          <GoalManager />
        </Card>
        <LimitsWidget limits={limits.data ?? []} title="Limits today" onChange={limits.reload} />
        <Card
          title="Quick note"
          action={
            <button type="button" onClick={() => openPage("notes")} className="text-xs text-focus-ink hover:underline">
              All notes
            </button>
          }
        >
          <QuickNote />
          {!phone && pattern.length > 0 && (
            <div className="mt-4 flex flex-col gap-2 border-t border-line pt-3.5">
              <span className="text-xs text-muted">This week&apos;s pattern</span>
              <InsightList insights={pattern} />
              {insightsLink}
            </div>
          )}
        </Card>
        {phone && (
          <Card title="This week">
            <div className="flex flex-col gap-2">
              <WeekBars />
              <InsightList insights={pattern} />
              {insightsLink}
            </div>
          </Card>
        )}
      </section>
    </>
  );
}
