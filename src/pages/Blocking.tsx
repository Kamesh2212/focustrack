import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { useBackToClose, useLoad } from "../lib/hooks";
import { takeRulesRequest, usePhoneLayout } from "../lib/nav";
import { rightNowText, weekBands } from "../lib/guardrails";
import { cx } from "../components/ui";
import { PageHeader } from "../components/PageHeader";
import { SchedulesCard } from "../components/Schedules";
import { ProfileTiles } from "../components/guardrails/ProfileTiles";
import { LimitsCard } from "../components/guardrails/LimitsCard";
import { WeekStrip } from "../components/guardrails/WeekStrip";
import { RulesCard } from "../components/guardrails/RulesCard";
import { RulesScreen } from "../components/guardrails/RulesScreen";
import { RulesSummary } from "../components/guardrails/RulesSummary";
import { BlockerWarning, ThisPhoneCard } from "../components/guardrails/ThisPhone";
import { useAppBlocking } from "../components/phone/appBlocking";
import { ProtectionBanner } from "../components/phone/protection";
import { useSiteBlocking } from "../components/phone/siteBlocking";

/** Guardrails (#121): what gets blocked, and when. Replaces the Blocking and Limits tabs. */
export default function Blocking() {
  // The header and the week strip both read these.
  const ff = useLoad(() => api.focusFirst(), [], 15000);
  const sched = useLoad(() => api.schedules(), [], 30000);
  const now = new Date();
  const on = !!(ff.data?.blocking || sched.data?.active);
  const phone = usePhoneLayout();
  const blocker = useAppBlocking();
  const sites = useSiteBlocking();
  const [rules, setRules] = useState(false);
  const overlay = useBackToClose(() => setRules(false));
  const openRules = () => {
    overlay.show();
    setRules(true);
    document.querySelector("main")?.scrollTo({ top: 0 });
  };

  // A banner on Today asked for Rules. Deferred, so a remount (StrictMode) asks only once.
  useEffect(() => {
    const t = setTimeout(() => takeRulesRequest() && phone && openRules());
    return () => clearTimeout(t);
    // Once, when the page opens.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const rightNow = (
    <span
      className={cx(
        "flex items-center gap-2 text-[13px]",
        phone ? "min-h-11 rounded-2xl px-3.5 py-3" : "rounded-full px-3.5 py-2",
        on ? "bg-focus-soft text-focus-ink" : "bg-sunken text-muted",
      )}
    >
      <span className={cx("h-2 w-2 shrink-0 rounded-full", on ? "bg-focus" : "bg-muted")} />
      {rightNowText(ff.data, sched.data)}
    </span>
  );
  const week = (
    <WeekStrip
      week={weekBands(sched.data?.schedules ?? [], ff.data, now)}
      today={(now.getDay() + 6) % 7}
      nowHours={now.getHours() + now.getMinutes() / 60}
    />
  );

  if (phone && rules) return <RulesScreen onBack={overlay.back} onFocusFirst={ff.reload} onSchedules={sched.reload} />;

  if (phone)
    return (
      <div className="flex flex-col gap-3">
        <PageHeader title="Guardrails" eyebrow="What gets blocked, and when" className="" />
        {rightNow}
        <ProtectionBanner />
        <BlockerWarning blocker={blocker} />
        {week}
        <LimitsCard />
        <ProfileTiles />
        <RulesSummary focusFirst={ff.data} schedules={sched.data} onOpen={openRules} />
        <ThisPhoneCard blocker={blocker} sites={sites} />
      </div>
    );

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Guardrails" subtitle="What gets blocked, and when. Everything here syncs to your other devices." actions={rightNow} />
      <ProtectionBanner />
      {week}
      <div className="grid grid-cols-1 items-start gap-5 min-[1100px]:grid-cols-12">
        <div className="flex min-w-0 flex-col gap-5 min-[1100px]:col-span-8">
          <ProfileTiles />
          <LimitsCard />
        </div>
        <div className="flex min-w-0 flex-col gap-5 min-[1100px]:col-span-4">
          <SchedulesCard onChange={sched.reload} />
          <RulesCard onChange={ff.reload} />
        </div>
      </div>
    </div>
  );
}
