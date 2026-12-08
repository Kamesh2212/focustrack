import { useEffect, useState } from "react";
import { Play, Search, SlidersHorizontal } from "lucide-react";
import { api } from "../lib/api";
import { useLoad, useNow } from "../lib/hooks";
import { fmtDuration, tsMs } from "../lib/format";
import { openPage } from "../lib/nav";
import { openPalette } from "../lib/commands";
import { LENGTHS, newSession, quickPlan, rememberMode, rememberedMode, usualProfile, type SessionMode } from "../lib/session";
import { greeting, ribbonHours } from "../lib/today";
import { isPhone, usePlatform } from "../lib/platform";
import type { Dashboard, FocusFirstStatus, StudyData } from "../lib/types";
import { Button, Card, ErrorNote, FIELD, Segmented, cx } from "../components/ui";
import { ActiveSession } from "../components/session/ActiveSession";
import { FocusFirstBanner } from "../components/FocusFirst";
import { GoalManager } from "../components/Goals";
import { PhoneAccessBanner } from "../components/PhoneAccess";
import { ScheduleBanner } from "../components/Schedules";
import { startSessionMusic } from "../components/FocusMusic";
import { QuickNote } from "../components/NotesPanel";
import { InsightList } from "../components/Insights";
import { LimitsWidget } from "../components/limits/LimitsWidget";

function remembered(key: string, fallback: string): string {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}

function remember(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* only a convenience */
  }
}

/** Productive time today (outer ring) and distracted time (inner ring), against Focus first's target when it's on. */
function DayRing({ productive, distracting, target }: { productive: number; distracting: number; target: number | null }) {
  const scale = Math.max(1, target ?? productive + distracting);
  const arc = (r: number, secs: number) => {
    const len = 2 * Math.PI * r;
    return `${Math.min(1, secs / scale) * len} ${len}`;
  };
  const label = `${fmtDuration(productive)} productive${target ? ` of ${fmtDuration(target)}` : ""}, ${fmtDuration(distracting)} distracted`;
  return (
    <div className="relative h-[180px] w-[180px] shrink-0">
      <svg width="180" height="180" viewBox="0 0 180 180" role="img" aria-label={label}>
        <circle cx="90" cy="90" r="80" fill="none" className="stroke-line" strokeWidth="12" />
        {productive > 0 && <circle cx="90" cy="90" r="80" fill="none" className="stroke-focus" strokeWidth="12" strokeLinecap="round" strokeDasharray={arc(80, productive)} transform="rotate(-90 90 90)" />}
        <circle cx="90" cy="90" r="62" fill="none" className="stroke-line" strokeWidth="5" />
        {distracting > 0 && <circle cx="90" cy="90" r="62" fill="none" className="stroke-distraction" strokeWidth="5" strokeLinecap="round" strokeDasharray={arc(62, distracting)} transform="rotate(-90 90 90)" />}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center" aria-hidden>
        <span className="tabular font-display text-[32px] font-semibold">{fmtDuration(productive)}</span>
        <span className="text-xs text-muted">{target ? `of ${fmtDuration(target)} focus` : "productive"}</span>
      </div>
    </div>
  );
}

/** Two taps to a session; everything else is under Customize. */
function QuickStart({ study, onStarted }: { study: StudyData | null; onStarted: () => void }) {
  const profiles = useLoad(() => api.profiles(), []);
  const [mode, setMode] = useState<SessionMode>(rememberedMode);
  const [length, setLength] = useState(() => remembered("ft-quick-length", "25"));
  const [subject, setSubject] = useState("");
  const [profileId, setProfileId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const plan = LENGTHS.find((l) => l.id === length) ?? LENGTHS[0];

  // Each mode starts with its usual blocking profile.
  useEffect(() => {
    const list = profiles.data ?? [];
    const usual = list.find((p) => p.name === usualProfile(mode)) ?? list[0];
    setProfileId(usual?.id ?? null);
  }, [profiles.data, mode]);

  const start = async () => {
    setError(null);
    setBusy(true);
    rememberMode(mode);
    remember("ft-quick-length", plan.id);
    try {
      await api.startFocus(quickPlan(mode, plan, profileId, subject));
      startSessionMusic();
      onStarted();
    } catch (e) {
      setError(String(e).replace(/^Error: /, ""));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex w-full min-w-0 flex-1 flex-col gap-3">
      <ErrorNote error={error} />
      <Segmented<SessionMode>
        value={mode}
        onChange={setMode}
        options={[
          { value: "focus", label: "Focus" },
          { value: "study", label: "Study" },
        ]}
      />
      <Segmented value={plan.id} onChange={setLength} options={LENGTHS.map((l) => ({ value: l.id, label: l.label }))} />
      <div className="flex flex-wrap gap-2">
        {mode === "study" && (
          <select value={subject} onChange={(e) => setSubject(e.target.value)} className={cx(FIELD, "h-9 min-w-0 max-w-full flex-1 basis-40 truncate")} aria-label="Subject">
            <option value="">No subject</option>
            {study?.subjects
              .filter((s) => !s.archived)
              .map((s) => (
                <option key={s.id} value={s.name}>
                  {s.name}
                </option>
              ))}
          </select>
        )}
        <select value={profileId ?? 0} onChange={(e) => setProfileId(Number(e.target.value) || null)} className={cx(FIELD, "h-9 min-w-0 max-w-full flex-1 basis-40 truncate")} aria-label="Blocks">
          <option value={0}>No blocking</option>
          {profiles.data?.map((p) => (
            <option key={p.id!} value={p.id!}>
              Blocks with {p.name}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-wrap gap-2">
        <div className="min-w-[10rem] flex-1 [&>button]:h-10 [&>button]:w-full">
          <Button variant="primary" onClick={start} disabled={busy || !profiles.data}>
            <Play size={14} /> Start {mode === "study" ? "studying" : "focusing"}
          </Button>
        </div>
        <div className="flex-1 sm:flex-none [&>button]:h-10 [&>button]:w-full">
          <Button onClick={() => newSession(mode)} title="Set up a session in full">
            <SlidersHorizontal size={14} /> Customize
          </Button>
        </div>
      </div>
    </div>
  );
}

/** What's in use right now, from the tracker. */
function liveText(d: Dashboard, now: number): string | null {
  const l = d.live;
  if (l.state === "paused") return "Tracking paused";
  if (l.state === "idle" || l.state === "locked") return "Away";
  const name = l.domain ?? l.appName;
  if (l.state !== "active" || !name) return null;
  return l.since ? `Using ${name} · ${fmtDuration((now - tsMs(l.since)) / 1000)}` : `Using ${name}`;
}

function DayCard({ d, focused, studied, wide }: { d: Dashboard | null; focused: { secs: number; note: string }; studied: { secs: number; note: string }; wide: boolean }) {
  const now = useNow(30000);
  const hours = d ? ribbonHours(d.hourly, new Date(now).getHours()) : [];
  const live = d ? liveText(d, now) : null;
  const several = (d?.devices.length ?? 0) > 1;
  const stats = [
    { label: "Screen time", value: d ? fmtDuration(d.screenSecs) : "–", note: several ? "all devices" : "this device" },
    { label: "Active", value: d ? fmtDuration(d.uniqueActiveSecs) : "–", note: d ? `${fmtDuration(d.idleSecs)} idle` : "" },
    { label: "Focused", value: fmtDuration(focused.secs), note: focused.note },
    { label: "Studied", value: fmtDuration(studied.secs), note: studied.note },
  ];
  return (
    <Card
      title="Your day, hour by hour"
      className={wide ? "lg:col-span-12" : "lg:col-span-7"}
      action={
        live && (
          <span className="flex items-center gap-2 text-xs text-muted">
            <span className={cx("h-2 w-2 rounded-full", live.startsWith("Using") ? "bg-ok" : "bg-line-strong")} aria-hidden />
            {live}
          </span>
        )
      }
    >
      <div role="img" aria-label={`Screen time by hour today: ${hours.filter((h) => h.secs > 0).map((h) => `${h.hour}:00 ${fmtDuration(h.secs)}`).join(", ") || "none yet"}`}>
        <div className="flex h-[72px] items-end gap-[3px]">
          {hours.map((h) => (
            <div
              key={h.hour}
              className={cx("flex-1 rounded-[7px]", h.secs > 0 ? "bg-line-strong" : "bg-line")}
              style={{ height: `${Math.max(14, Math.min(100, (h.secs / 3600) * 100))}%` }}
              title={`${String(h.hour).padStart(2, "0")}:00 · ${fmtDuration(h.secs)}`}
            />
          ))}
        </div>
        <div className="mt-2 flex justify-between text-[11px] text-muted" aria-hidden>
          <span>{String(hours[0]?.hour ?? 6).padStart(2, "0")}</span>
          <span>now</span>
        </div>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="rounded-[14px] bg-sunken p-3.5">
            <p className="text-xs text-muted">{s.label}</p>
            <p className="tabular mt-1 font-display text-[22px] font-semibold">{s.value}</p>
            <p className="mt-0.5 text-[11px] text-muted">{s.note}</p>
          </div>
        ))}
      </div>
    </Card>
  );
}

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
      <PhoneAccessBanner />
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[13px] text-muted">{new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}</p>
          <h1 className="mt-1 font-display text-3xl font-semibold tracking-tight">
            {greeting(new Date().getHours(), ffOn?.blocking ? ffOn.targetSecs - ffOn.productiveSecs : null, focusedSecs)}
          </h1>
        </div>
        <HeaderTools />
      </div>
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
