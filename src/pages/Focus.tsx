import { useState } from "react";
import { Plus } from "lucide-react";
import { api } from "../lib/api";
import { useLoad } from "../lib/hooks";
import { clock, dayLabel, fmtDuration, today } from "../lib/format";
import { openPage, usePhoneLayout } from "../lib/nav";
import { newSession, rememberedMode } from "../lib/session";
import { filterSessions, interruptionOf, rangeStart, sessionGoal, sessionStats, whenLabel, type KindFilter, type Range } from "../lib/sessions";
import type { FocusEvent, FocusRecord, GoalStatus } from "../lib/types";
import { Button, Card, ErrorNote, Segmented, cx } from "../components/ui";
import { PageHeader } from "../components/PageHeader";
import { RunningBanner } from "../components/session/ActiveSession";
import { HistoryList } from "../components/session/HistoryList";
import { SessionGoalCard } from "../components/session/SessionGoalCard";
import { SessionTable } from "../components/session/SessionTable";

/** Every focus and study session, with filters and the week's totals (#114). */
export default function Sessions() {
  const { data, error } = useLoad(() => api.focus(), [], 5000);
  const events = useLoad(() => api.focusEvents(), [], 60000).data ?? [];
  const goalsLoad = useLoad(() => api.goals(), []);
  const goals = goalsLoad.data ?? [];
  const [kind, setKind] = useState<KindFilter>("all");
  const [range, setRange] = useState<Range>("week");
  const phone = usePhoneLayout();
  const day = today();
  const list = filterSessions(data?.history ?? [], kind, range, day);
  const shownEvents = events.filter((e) => e.at.slice(0, 10) >= rangeStart(range, day));

  const filters = (
    <>
      <Segmented
        label="Kind"
        value={kind}
        onChange={setKind}
        touch={phone}
        options={[
          { value: "all", label: "All" },
          { value: "focus", label: "Focus" },
          { value: "study", label: "Study" },
        ]}
      />
      <Segmented
        label="Range"
        value={range}
        onChange={setRange}
        touch={phone}
        options={[
          { value: "week", label: "This week" },
          { value: "month", label: "30 days" },
        ]}
      />
    </>
  );
  const start = (
    <Button variant="primary" size={phone ? "touch" : "md"} onClick={() => newSession(kind === "all" ? rememberedMode() : kind)}>
      <Plus size={15} /> New session
    </Button>
  );
  const totals = <Totals list={list} events={events} range={range} />;
  const interruptions = <Interruptions events={shownEvents} history={data?.history ?? []} />;

  return (
    <>
      <PageHeader
        title="Sessions"
        className={phone ? "mb-3" : "mb-5"}
        rowClassName="items-center gap-3"
        titleClassName="flex-1 basis-48"
        controls={
          phone ? (
            start
          ) : (
            <>
              {filters}
              {start}
            </>
          )
        }
      />
      <ErrorNote error={error} />
      {data?.active && <RunningBanner f={data.active} />}

      {phone ? (
        <div className="flex flex-col gap-3">
          <SessionGoalCard goal={sessionGoal(goals)} onSaved={goalsLoad.reload} />
          <Card title="History" compact>
            <div className="mb-2 flex flex-wrap gap-x-4 gap-y-2">{filters}</div>
            <HistoryList items={list} events={events} />
          </Card>
          {interruptions}
          {totals}
        </div>
      ) : (
        <>
          {totals}

          <div className="mt-5 grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
            <section aria-label="All sessions" className="min-w-0 overflow-x-auto rounded-3xl border border-line bg-surface p-2 lg:col-span-8">
              <SessionTable items={list} events={events} />
            </section>
            <aside className="flex min-w-0 flex-col gap-5 lg:col-span-4">
              {interruptions}
              <SessionGoal goals={goals} />
            </aside>
          </div>
        </>
      )}
    </>
  );
}

function Totals({ list, events, range }: { list: FocusRecord[]; events: FocusEvent[]; range: Range }) {
  const s = sessionStats(list, events);
  const phone = usePhoneLayout();
  const tiles = [
    { label: "Sessions", value: String(s.count), note: `${s.study} study · ${s.count - s.study} focus` },
    { label: "Focused", value: fmtDuration(s.focusedSecs), note: `of ${fmtDuration(s.plannedSecs)} planned` },
    { label: "Finished", value: `${s.completed} of ${s.count}`, note: `${s.endedEarly} ended early · ${s.paused} paused` },
    {
      label: "Longest",
      value: s.longest ? fmtDuration(s.longest.actualSecs) : "–",
      note: s.longest ? `${s.longest.label} · ${dayLabel(s.longest.day)}` : "No sessions yet",
    },
  ];
  return (
    <section aria-label={range === "week" ? "This week" : "Last 30 days"} className={cx("grid grid-cols-2 xl:grid-cols-4", phone ? "gap-3" : "gap-4")}>
      {tiles.map((t) => (
        <div key={t.label} className={cx("flex min-w-0 flex-col gap-1 rounded-3xl border border-line bg-surface", phone ? "p-4" : "p-[22px]")}>
          <span className="text-xs text-muted">{t.label}</span>
          <span className="tabular font-display text-[26px] font-semibold">{t.value}</span>
          <span className={cx("text-xs text-muted", phone ? "break-words" : "truncate")}>{t.note}</span>
        </div>
      ))}
    </section>
  );
}

/** Sessions cut short by quitting FocusTrack, or by it being closed (#10). */
function Interruptions({ events, history }: { events: FocusEvent[]; history: FocusRecord[] }) {
  const phone = usePhoneLayout();
  const left = (e: FocusEvent) => {
    const r = history.find((x) => interruptionOf(x, [e]));
    return r ? ` · ${fmtDuration(Math.max(0, r.plannedSecs - r.actualSecs))} left` : "";
  };
  return (
    <Card title="Interruptions" compact={phone} action={<span className="text-xs text-muted">{events.length}</span>}>
      {events.length > 0 && (
        <ul className="mb-3 flex flex-col gap-2">
          {events.map((e) => {
            const at = e.at.slice(0, 10);
            return (
              <li key={e.at + e.kind} className={cx("flex gap-3 text-[13px]", phone ? "min-h-[52px] items-center" : "items-start rounded-xl bg-sunken px-3 py-2.5")}>
                {!phone && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-distraction" aria-hidden />}
                <span className={cx("min-w-0 flex-1", phone && "break-words text-sm")}>
                  {e.kind === "quit" ? "FocusTrack was quit during " : "FocusTrack closed during "}
                  {e.label}
                  <span className="block text-xs text-muted">
                    {phone ? whenLabel(at, today()) : dayLabel(at)} {clock(e.at)}
                    {left(e)}
                  </span>
                </span>
              </li>
            );
          })}
        </ul>
      )}
      <p className="text-xs leading-relaxed text-muted">
        {events.length ? "" : "None in this range. "}Quitting FocusTrack, or it closing, during a session ends the session and is noted here.
      </p>
    </Card>
  );
}

function SessionGoal({ goals }: { goals: GoalStatus[] }) {
  const g = goals.find((x) => x.kind === "min_focus_sessions" && x.enabled);
  return (
    <Card
      title="Daily goals"
      action={
        <button type="button" onClick={() => openPage("dashboard")} className="text-xs text-focus-ink hover:underline">
          On Today
        </button>
      }
    >
      <p className="text-xs leading-relaxed text-muted">
        {g
          ? `${g.label} · ${g.current} of ${g.target} today. Finished sessions count toward it on every device.`
          : "No session goal yet. Add a “Focus sessions” goal on Today to aim for a number a day."}
      </p>
    </Card>
  );
}
