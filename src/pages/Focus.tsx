import { useState } from "react";
import { Plus } from "lucide-react";
import { api } from "../lib/api";
import { useLoad } from "../lib/hooks";
import { clock, dayLabel, fmtDuration, today } from "../lib/format";
import { openPage } from "../lib/nav";
import { newSession, rememberedMode } from "../lib/session";
import { filterSessions, interruptionOf, rangeStart, sessionStats, type KindFilter, type Range } from "../lib/sessions";
import type { FocusEvent, FocusRecord, GoalStatus } from "../lib/types";
import { Button, Card, ErrorNote, Segmented } from "../components/ui";
import { PageHeader } from "../components/PageHeader";
import { RunningBanner } from "../components/session/ActiveSession";
import { SessionTable } from "../components/session/SessionTable";

/** Every focus and study session, with filters and the week's totals (#114). */
export default function Sessions() {
  const { data, error } = useLoad(() => api.focus(), [], 5000);
  const events = useLoad(() => api.focusEvents(), [], 60000).data ?? [];
  const goals = useLoad(() => api.goals(), []).data ?? [];
  const [kind, setKind] = useState<KindFilter>("all");
  const [range, setRange] = useState<Range>("week");
  const day = today();
  const list = filterSessions(data?.history ?? [], kind, range, day);
  const shownEvents = events.filter((e) => e.at.slice(0, 10) >= rangeStart(range, day));

  return (
    <>
      <PageHeader
        title="Sessions"
        className="mb-5"
        rowClassName="items-center gap-3"
        titleClassName="flex-1 basis-48"
        controls={
          <>
            <Segmented
              label="Kind"
              value={kind}
              onChange={setKind}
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
              options={[
                { value: "week", label: "This week" },
                { value: "month", label: "30 days" },
              ]}
            />
            <Button variant="primary" onClick={() => newSession(kind === "all" ? rememberedMode() : kind)}>
              <Plus size={15} /> New session
            </Button>
          </>
        }
      />
      <ErrorNote error={error} />
      {data?.active && <RunningBanner f={data.active} />}

      <Totals list={list} events={events} range={range} />

      <div className="mt-5 grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        <section aria-label="All sessions" className="min-w-0 overflow-x-auto rounded-3xl border border-line bg-surface p-2 lg:col-span-8">
          <SessionTable items={list} events={events} />
        </section>
        <aside className="flex min-w-0 flex-col gap-5 lg:col-span-4">
          <Interruptions events={shownEvents} history={data?.history ?? []} />
          <SessionGoal goals={goals} />
        </aside>
      </div>
    </>
  );
}

function Totals({ list, events, range }: { list: FocusRecord[]; events: FocusEvent[]; range: Range }) {
  const s = sessionStats(list, events);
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
    <section aria-label={range === "week" ? "This week" : "Last 30 days"} className="grid grid-cols-2 gap-4 xl:grid-cols-4">
      {tiles.map((t) => (
        <div key={t.label} className="flex min-w-0 flex-col gap-1 rounded-3xl border border-line bg-surface p-[22px]">
          <span className="text-xs text-muted">{t.label}</span>
          <span className="tabular font-display text-[26px] font-semibold">{t.value}</span>
          <span className="truncate text-xs text-muted">{t.note}</span>
        </div>
      ))}
    </section>
  );
}

/** Sessions cut short by quitting FocusTrack, or by it being closed (#10). */
function Interruptions({ events, history }: { events: FocusEvent[]; history: FocusRecord[] }) {
  const left = (e: FocusEvent) => {
    const r = history.find((x) => interruptionOf(x, [e]));
    return r ? ` · ${fmtDuration(Math.max(0, r.plannedSecs - r.actualSecs))} left` : "";
  };
  return (
    <Card title="Interruptions" action={<span className="text-xs text-muted">{events.length}</span>}>
      {events.length > 0 && (
        <ul className="mb-3 flex flex-col gap-2">
          {events.map((e) => (
            <li key={e.at + e.kind} className="flex items-start gap-3 rounded-xl bg-sunken px-3 py-2.5 text-[13px]">
              <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-distraction" aria-hidden />
              <span className="min-w-0 flex-1">
                {e.kind === "quit" ? "FocusTrack was quit during " : "FocusTrack closed during "}
                {e.label}
                <span className="block text-xs text-muted">
                  {dayLabel(e.at.slice(0, 10))} {clock(e.at)}
                  {left(e)}
                </span>
              </span>
            </li>
          ))}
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
