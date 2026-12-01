import { useState } from "react";
import { AppWindow, Globe, Layers, Pencil, Plus, Trash2, X } from "lucide-react";
import { PauseCard } from "../components/Mindful";
import { api } from "../lib/api";
import { isPhone, usePlatform } from "../lib/platform";
import { useLoad } from "../lib/hooks";
import { addDays, fmtDuration, today } from "../lib/format";
import type { LimitPeriod, LimitAction, LimitMember, LimitReach, LimitStatus } from "../lib/types";
import { AppBadge, Button, Card, Empty, ErrorNote, PageHeader, Segmented, Toggle, cx } from "../components/ui";

type TargetType = "app" | "website";

interface Draft {
  targetType: TargetType;
  targetId: number | null;
  hours: number;
  minutes: number;
  warnPct: number;
  action: LimitAction;
  enabled: boolean;
  reach: LimitReach;
  /** App groups (#6). */
  label: string;
  members: LimitMember[];
  /** #31: per day or a weekly budget; a day's own limit in minutes (null: the usual one). */
  period: LimitPeriod;
  dayMins: (number | null)[];
}

const WEEKDAYS = Array.from({ length: 7 }, (_, i) =>
  // 2024-01-01 was a Monday.
  new Date(2024, 0, 1 + i).toLocaleDateString(undefined, { weekday: "short" }),
);

/** What someone typed: an exe, an Android package (com.example.app) or a website. */
export function memberFromText(text: string): LimitMember | null {
  const key = text.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/^www\./, "");
  if (!key || /\s/.test(key)) return null;
  if (key.endsWith(".exe")) return { kind: "app", key };
  if (/^(com|org|net|io|tv|me|app|co|ai|de|uk|in)\.[a-z0-9_]+\.[a-z0-9_.]+$/.test(key) && !/\.(com|org|net|io)$/.test(key)) {
    return { kind: "app", key };
  }
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(key)) return { kind: "website", key };
  return null;
}

/** "tiktok.com, Discord" */
function memberLabel(m: LimitMember): string {
  return m.kind === "app" ? m.key.replace(/\.exe$/, "") : m.key;
}

const ACTIONS: { value: LimitAction; label: string; short: string; appDesc: string; siteDesc: string }[] = [
  { value: "notify", label: "Notify only", short: "notifies", appDesc: "Warn me at the warning level and when I reach the limit.", siteDesc: "Warn me at the warning level and when I reach the limit." },
  { value: "warn_then_block", label: "Warn, then block", short: "warns, then blocks", appDesc: "Warn me first; at the limit, give me 1 minute to save, then close the app for the rest of the day.", siteDesc: "Warn me first; at the limit, give me 1 minute, then block the site." },
  { value: "block", label: "Block at the limit", short: "blocks", appDesc: "Close the app as soon as the limit is reached and keep it closed today.", siteDesc: "Block the site as soon as the limit is reached." },
];

const PRESETS = [15, 30, 60, 90, 120, 180];

function emptyDraft(targetType: TargetType = "website"): Draft {
  return {
    targetType,
    targetId: null,
    hours: 1,
    minutes: 0,
    warnPct: 80,
    action: "warn_then_block",
    enabled: true,
    reach: "device",
    label: "",
    members: [],
    period: "day",
    dayMins: Array(7).fill(null),
  };
}

function LimitEditor({
  initial,
  existing,
  onDone,
  onCancel,
}: {
  initial: Draft;
  existing: LimitStatus[];
  onDone: () => void;
  onCancel: () => void;
}) {
  const [d, setD] = useState<Draft>(initial);
  const [error, setError] = useState<string | null>(null);
  const editing = initial.targetId !== null;
  const from = addDays(today(), -29);
  const apps = useLoad(() => api.apps(from, today()), []);
  const sites = useLoad(() => api.websites(from, today()), []);
  const installed = useLoad(() => api.installedApps(), []);
  const sync = useLoad(() => api.syncStatus(), []);
  // Offer "all my devices" when signed in to sync, or when the limit already has it.
  const canReach = Boolean(sync.data?.signedIn) || initial.reach === "all";
  // "id:<n>" for apps/sites FocusTrack knows, "exe:<name>" for installed apps never used yet.
  const [pick, setPick] = useState(initial.targetId !== null ? `id:${initial.targetId}` : "");

  const taken = new Set(existing.filter((l) => l.targetType === d.targetType).map((l) => l.targetId));
  const known =
    d.targetType === "app"
      ? (apps.data ?? []).map((a) => ({ id: a.id, label: a.name, secs: a.secs, exe: a.exeName.toLowerCase() }))
      : (sites.data ?? []).map((s) => ({ id: s.id, label: s.domain, secs: s.secs, exe: "" }));
  const available = known.filter((o) => editing || !taken.has(o.id));
  const knownExes = new Set(known.map((o) => o.exe));
  const installedOnly =
    d.targetType === "app" ? (installed.data ?? []).filter((a) => !knownExes.has(a.exeName.toLowerCase())) : [];
  const limitSecs = d.hours * 3600 + d.minutes * 60;

  const save = async () => {
    setError(null);
    if (!pick) return setError(`Choose ${d.targetType === "app" ? "an application" : "a website"}.`);
    if (limitSecs < 60) return setError("The limit must be at least 1 minute.");
    if (d.period === "day" && limitSecs > 24 * 3600) return setError("A daily limit can be at most 24 hours.");
    try {
      let targetId: number;
      if (pick.startsWith("exe:")) {
        const app = installedOnly.find((a) => a.exeName === pick.slice(4));
        if (!app) return setError("That application is no longer available.");
        targetId = await api.ensureApp(app);
      } else {
        targetId = Number(pick.slice(3));
      }
      await api.setLimit({
        targetType: d.targetType,
        targetId,
        dailyLimitSecs: limitSecs,
        warnPct: d.warnPct,
        action: d.action,
        enabled: d.enabled,
        reach: d.reach,
        label: d.label.trim() || null,
        members: d.members,
        period: d.period,
        daySecs: d.period === "day" && d.dayMins.some((m) => m !== null) ? d.dayMins.map((m) => (m === null ? null : m * 60)) : [],
      });
      onDone();
    } catch (e) {
      setError(String(e));
    }
  };

  const field = "rounded-md border border-slate-200 bg-white px-2 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900";

  return (
    <Card title={editing ? "Edit limit" : "New daily limit"} className="mb-4 border-indigo-200 dark:border-indigo-900">
      <ErrorNote error={error} />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="space-y-3">
          {!editing && (
            <Segmented<TargetType>
              value={d.targetType}
              onChange={(t) => {
                setD({ ...d, targetType: t, targetId: null });
                setPick("");
              }}
              options={[
                { value: "website", label: "Website" },
                { value: "app", label: "Application" },
              ]}
            />
          )}
          <label className="block text-sm">
            <span className="mb-1 block text-slate-500">{d.targetType === "app" ? "Application" : "Website"}</span>
            <select value={pick} disabled={editing} onChange={(e) => setPick(e.target.value)} className={cx(field, "w-full")}>
              <option value="">Choose…</option>
              {d.targetType === "app" ? (
                <>
                  {available.length > 0 && (
                    <optgroup label="Used on this PC">
                      {available.map((o) => (
                        <option key={o.id} value={`id:${o.id}`}>
                          {o.label} {o.secs > 0 ? `· ${fmtDuration(o.secs / 30)}/day avg` : ""}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {installedOnly.length > 0 && (
                    <optgroup label="Installed">
                      {installedOnly.map((a) => (
                        <option key={a.exeName} value={`exe:${a.exeName}`}>
                          {a.name}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </>
              ) : (
                available.map((o) => (
                  <option key={o.id} value={`id:${o.id}`}>
                    {o.label} {o.secs > 0 ? `· ${fmtDuration(o.secs / 30)}/day avg` : ""}
                  </option>
                ))
              )}
            </select>
            {d.targetType === "app" && installed.loading && !installed.data && (
              <span className="mt-1 block text-xs text-slate-500">Looking for installed applications…</span>
            )}
            {!editing && d.targetType === "website" && available.length === 0 && (
              <span className="mt-1 block text-xs text-slate-500">
                Websites appear here once the browser extension has recorded them.
              </span>
            )}
          </label>
          <GroupEditor
            label={d.label}
            members={d.members}
            options={[
              ...(apps.data ?? []).map((a) => ({ kind: "app" as const, key: a.exeName.toLowerCase(), name: a.name })),
              ...(sites.data ?? []).map((s) => ({ kind: "website" as const, key: s.domain.toLowerCase(), name: s.domain })),
            ]}
            onChange={(label, members) => setD({ ...d, label, members })}
          />
        </div>

        <div className="space-y-3">
          <div className="text-sm">
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
              <span className="text-slate-500">{d.period === "week" ? "Limit per week (Monday to Sunday)" : "Daily limit"}</span>
              <Segmented<LimitPeriod>
                value={d.period}
                onChange={(period) =>
                  setD({
                    ...d,
                    period,
                    // A week's budget starts at a week of today's limit, and back.
                    hours: period === "week" && d.period === "day" ? Math.min(167, d.hours * 7 + Math.floor((d.minutes * 7) / 60)) : period === "day" && d.period === "week" ? Math.min(23, Math.floor(d.hours / 7)) : d.hours,
                    minutes: period === d.period ? d.minutes : period === "week" ? (d.minutes * 7) % 60 : 0,
                  })
                }
                options={[
                  { value: "day", label: "Per day" },
                  { value: "week", label: "Per week" },
                ]}
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="number"
                min={0}
                max={d.period === "week" ? 167 : 23}
                value={d.hours}
                onChange={(e) => setD({ ...d, hours: Math.max(0, Math.min(d.period === "week" ? 167 : 23, Number(e.target.value) || 0)) })}
                className={cx(field, "w-16")}
                aria-label="Hours"
              />
              h
              <input
                type="number"
                min={0}
                max={59}
                step={5}
                value={d.minutes}
                onChange={(e) => setD({ ...d, minutes: Math.max(0, Math.min(59, Number(e.target.value) || 0)) })}
                className={cx(field, "w-16")}
                aria-label="Minutes"
              />
              m
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {PRESETS.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setD({ ...d, hours: Math.floor(m / 60), minutes: m % 60 })}
                  className={cx(
                    "rounded-full border px-2.5 py-0.5 text-xs",
                    limitSecs === m * 60
                      ? "border-indigo-600 bg-indigo-600 text-white"
                      : "border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800",
                  )}
                >
                  {fmtDuration(m * 60)}
                </button>
              ))}
            </div>
            {d.period === "day" && <DayPlan d={d} onChange={(dayMins) => setD({ ...d, dayMins })} usual={limitSecs} />}
          </div>
          <label className="flex items-center gap-2 text-sm">
            <span className="text-slate-500">Warn me at</span>
            <select value={d.warnPct} onChange={(e) => setD({ ...d, warnPct: Number(e.target.value) })} className={field}>
              {[50, 75, 80, 90].map((p) => (
                <option key={p} value={p}>
                  {p}%
                </option>
              ))}
            </select>
          </label>
          <fieldset className="text-sm">
            <legend className="mb-1.5 text-slate-500">When the limit is reached</legend>
            <div className="space-y-1.5">
              {ACTIONS.map((a) => (
                <label key={a.value} className="flex cursor-pointer items-start gap-2">
                  <input type="radio" name="limit-action" checked={d.action === a.value} onChange={() => setD({ ...d, action: a.value })} className="mt-1" />
                  <span>
                    <span className="font-medium">{a.label}</span>
                    <span className="block text-xs text-slate-500">{d.targetType === "app" ? a.appDesc : a.siteDesc}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          {canReach && (
            <div className="text-sm">
              <span className="mb-1 block text-slate-500">Counts usage on</span>
              <Segmented<LimitReach>
                value={d.reach}
                onChange={(reach) => setD({ ...d, reach })}
                options={[
                  { value: "device", label: "This device" },
                  { value: "all", label: "All my devices" },
                ]}
              />
              {d.reach === "all" && (
                <span className="mt-1 block text-xs text-slate-500">
                  Time on every synced device adds up{d.targetType === "website" ? ", including the site's phone app (YouTube app for youtube.com)" : ""}.
                  A device only learns about the others' time when they sync, so blocking can lag by a few minutes, and an
                  offline device keeps counting its own time only.
                </span>
              )}
            </div>
          )}
        </div>
      </div>
      <div className="mt-5 flex gap-2">
        <Button variant="primary" onClick={save}>
          {editing ? "Save changes" : "Add limit"}
        </Button>
        <Button onClick={onCancel}>Cancel</Button>
      </div>
    </Card>
  );
}

/** #31: some weekdays can have their own limit (none at all on school days, more at the weekend). */
function DayPlan({ d, usual, onChange }: { d: Draft; usual: number; onChange: (dayMins: (number | null)[]) => void }) {
  const [open, setOpen] = useState(d.dayMins.some((m) => m !== null));
  // No spinner arrows: they'd leave no room for "120" in these narrow boxes.
  const field =
    "w-full rounded-md border border-slate-200 bg-white px-0.5 py-1 text-center text-sm tabular [appearance:textfield] dark:border-slate-700 dark:bg-slate-900 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none";
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="mt-2 text-xs text-indigo-600 hover:underline dark:text-indigo-400">
        Different limits on some days…
      </button>
    );
  }
  return (
    <div className="mt-3 rounded-lg border border-slate-200 p-2.5 dark:border-slate-700">
      <div className="mb-1.5 flex items-center justify-between text-xs text-slate-500">
        <span>Minutes on each day (blank: {fmtDuration(usual)}; 0: not at all)</span>
        <button
          type="button"
          onClick={() => {
            onChange(Array(7).fill(null));
            setOpen(false);
          }}
          className="text-slate-500 hover:text-rose-600"
        >
          Clear
        </button>
      </div>
      <div className="grid grid-cols-7 gap-1">
        {WEEKDAYS.map((name, i) => (
          <label key={name} className={cx("text-center text-[11px]", i >= 5 ? "text-amber-600 dark:text-amber-400" : "text-slate-500")}>
            {name}
            <input
              type="number"
              min={0}
              max={1440}
              step={15}
              value={d.dayMins[i] ?? ""}
              placeholder={String(Math.round(usual / 60))}
              onChange={(e) => {
                const next = [...d.dayMins];
                next[i] = e.target.value === "" ? null : Math.max(0, Math.min(1440, Math.round(Number(e.target.value) || 0)));
                onChange(next);
              }}
              className={cx(field, "mt-0.5")}
              aria-label={`${name} limit in minutes`}
            />
          </label>
        ))}
      </div>
    </div>
  );
}

/** "Sat 2h · Sun 2h" for a limit's own weekdays. */
function dayPlanText(l: LimitStatus): string {
  return l.daySecs
    .map((s, i) => (s === null ? null : `${WEEKDAYS[i]} ${s === 0 ? "none" : fmtDuration(s)}`))
    .filter(Boolean)
    .join(" · ");
}

/**
 * App groups (#6): one limit for several apps and websites, such as "Social
 * media" = Instagram + instagram.com + tiktok.com. They all count toward the
 * limit and are all blocked when it's used up, on every device it applies to.
 */
function GroupEditor({
  label,
  members,
  options,
  onChange,
}: {
  label: string;
  members: LimitMember[];
  options: { kind: "app" | "website"; key: string; name: string }[];
  onChange: (label: string, members: LimitMember[]) => void;
}) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const field = "rounded-md border border-slate-200 bg-white px-2 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900";
  const has = (m: LimitMember) => members.some((x) => x.kind === m.kind && x.key === m.key);
  const add = (m: LimitMember | null) => {
    setError(null);
    if (!m) return setError("Type an app (discord.exe, com.instagram.android) or a website (tiktok.com).");
    if (has(m)) return;
    if (members.length >= 50) return setError("A group can have at most 50 apps and websites.");
    onChange(label, [...members, m]);
    setText("");
  };
  const choices = options.filter((o) => !has(o));
  return (
    <div className="rounded-lg border border-dashed border-slate-300 p-3 text-sm dark:border-slate-700">
      <div className="mb-1 flex items-center gap-1.5 font-medium">
        <Layers size={14} className="text-indigo-500" /> Group (optional)
      </div>
      <p className="mb-2 text-xs text-slate-500">
        Add more apps and websites to share this limit: time on all of them adds up, and all of them are blocked when it&apos;s used up.
      </p>
      <input
        value={label}
        onChange={(e) => onChange(e.target.value, members)}
        placeholder="Group name, e.g. Social media"
        maxLength={60}
        className={cx(field, "mb-2 w-full")}
        aria-label="Group name"
      />
      {members.length > 0 && (
        <ul className="mb-2 flex flex-wrap gap-1.5" aria-label="In this group">
          {members.map((m) => (
            <li
              key={`${m.kind}:${m.key}`}
              className="flex items-center gap-1 rounded-full bg-indigo-50 py-0.5 pl-2 pr-1 text-xs text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200"
            >
              {m.kind === "app" ? <AppWindow size={11} /> : <Globe size={11} />}
              {memberLabel(m)}
              <button
                type="button"
                onClick={() => onChange(label, members.filter((x) => x !== m))}
                className="rounded-full p-0.5 hover:bg-indigo-100 dark:hover:bg-indigo-900"
                aria-label={`Remove ${memberLabel(m)} from the group`}
              >
                <X size={11} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
        {choices.length > 0 && (
          <select
            value=""
            onChange={(e) => {
              const o = choices.find((c) => `${c.kind}:${c.key}` === e.target.value);
              if (o) add({ kind: o.kind, key: o.key });
            }}
            className={cx(field, "w-full")}
            aria-label="Add an app or website you've used"
          >
            <option value="">Add one you&apos;ve used…</option>
            <optgroup label="Apps">
              {choices.filter((c) => c.kind === "app").map((c) => (
                <option key={`app:${c.key}`} value={`app:${c.key}`}>
                  {c.name}
                </option>
              ))}
            </optgroup>
            <optgroup label="Websites">
              {choices.filter((c) => c.kind === "website").map((c) => (
                <option key={`website:${c.key}`} value={`website:${c.key}`}>
                  {c.name}
                </option>
              ))}
            </optgroup>
          </select>
        )}
        <div className="flex w-full min-w-0 gap-2">
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                add(memberFromText(text));
              }
            }}
            placeholder="or type: tiktok.com, discord.exe"
            className={cx(field, "min-w-0 flex-1")}
            aria-label="Add an app or website by name"
          />
          <Button onClick={() => add(memberFromText(text))} disabled={!text.trim()}>
            Add
          </Button>
        </div>
      </div>
      {error && <p className="mt-1 text-xs text-rose-600">{error}</p>}
    </div>
  );
}

function LimitRow({ l, onEdit, onChange, onError }: { l: LimitStatus; onEdit: () => void; onChange: () => void; onError: (e: string) => void }) {
  const allowed = l.dailyLimitSecs + l.extraSecs;
  const pct = Math.min(100, (l.usedSecs / allowed) * 100);
  const over = l.usedSecs >= allowed;
  const warn = !over && pct >= l.warnPct;
  const Icon = l.targetType === "app" ? AppWindow : Globe;
  return (
    <li className={cx("flex flex-wrap items-center gap-4 py-4", !l.enabled && "opacity-50")}>
      <AppBadge name={l.label || l.name} color={l.color} />
      <div className="min-w-[200px] flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium">{l.label || l.name}</span>
          {l.members.length > 0 ? <Layers size={13} className="text-indigo-400" /> : <Icon size={13} className="text-slate-400" />}
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            {ACTIONS.find((a) => a.value === l.action)?.short}
          </span>
          {l.scope && (
            <span
              className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300"
              title={`Programs started from ${l.scope} (such as games from this launcher) count toward and are blocked by this limit.`}
            >
              includes games in this launcher
            </span>
          )}
          {l.reach === "all" && (
            <span
              className="rounded-full bg-sky-50 px-2 py-0.5 text-[11px] text-sky-700 dark:bg-sky-950 dark:text-sky-300"
              title="Usage on all your synced devices counts toward this limit."
            >
              all devices
            </span>
          )}
          {l.extraSecs > 0 && (
            <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] text-amber-700 dark:bg-amber-950 dark:text-amber-300">
              +{fmtDuration(l.extraSecs)} today
            </span>
          )}
          {l.period === "week" && (
            <span
              className="rounded-full bg-violet-50 px-2 py-0.5 text-[11px] text-violet-700 dark:bg-violet-950 dark:text-violet-300"
              title="A budget for the whole week, Monday to Sunday."
            >
              weekly
            </span>
          )}
          {l.period === "day" && l.daySecs.some((s) => s !== null) && (
            <span
              className="rounded-full bg-violet-50 px-2 py-0.5 text-[11px] text-violet-700 dark:bg-violet-950 dark:text-violet-300"
              title={`Usually ${fmtDuration(l.baseLimitSecs)}. ${dayPlanText(l)}`}
            >
              varies by day
            </span>
          )}
        </div>
        {l.members.length > 0 && (
          <div className="mt-1 truncate text-xs text-slate-500" title={[l.name, ...l.members.map(memberLabel)].join(", ")}>
            {[l.name, ...l.members.map(memberLabel)].join(" · ")}
          </div>
        )}
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
          <div
            className={cx("h-full rounded-full", over ? "bg-rose-500" : warn ? "bg-amber-500" : "bg-indigo-500")}
            style={{ width: `${Math.max(1.5, pct)}%` }}
          />
        </div>
        <div className="tabular mt-1.5 flex justify-between text-xs text-slate-500">
          <span>
            {fmtDuration(l.usedSecs)} of {fmtDuration(allowed)} {l.period === "week" ? "this week" : "today"}
            {l.othersSecs > 0 && ` · ${fmtDuration(l.othersSecs)} on other devices`}
          </span>
          <span className={cx(over && "font-medium text-rose-600 dark:text-rose-400", warn && "text-amber-600 dark:text-amber-400")}>
            {over ? (l.action === "notify" ? "Limit reached" : "Limit reached · blocked") : `${fmtDuration(allowed - l.usedSecs)} left`}
          </span>
        </div>
      </div>
      <div className="flex items-center gap-1">
        {over && l.action !== "notify" && l.enabled && (
          <Button
            onClick={async () => {
              try {
                await api.overrideLimit(l.id);
                onChange();
              } catch (e) {
                onError(String(e));
              }
            }}
            title="Unblock for 15 more minutes today"
          >
            +15 min
          </Button>
        )}
        <Toggle
          label={`Limit for ${l.name} enabled`}
          checked={l.enabled}
          onChange={async (on) => {
            await api.setLimit({ ...l, enabled: on });
            onChange();
          }}
        />
        <button onClick={onEdit} className="ml-2 rounded p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label={`Edit limit for ${l.name}`}>
          <Pencil size={15} />
        </button>
        <button
          onClick={async () => {
            await api.deleteLimit(l.id);
            onChange();
          }}
          className="rounded p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950"
          aria-label={`Delete limit for ${l.name}`}
        >
          <Trash2 size={15} />
        </button>
      </div>
    </li>
  );
}

export default function Limits() {
  const { data, error, reload } = useLoad(() => api.limits(), [], 15000);
  const [actionError, setActionError] = useState<string | null>(null);
  const [editor, setEditor] = useState<{ draft: Draft; key: number } | null>(null);
  const limits = data ?? [];

  const phone = isPhone(usePlatform());
  // Phones can't see websites (only block them): apps first.
  const openNew = () => setEditor({ draft: emptyDraft(phone ? "app" : "website"), key: Date.now() });
  const openEdit = (l: LimitStatus) =>
    setEditor({
      key: Date.now(),
      draft: {
        targetType: l.targetType,
        targetId: l.targetId,
        hours: Math.floor((l.baseLimitSecs ?? l.dailyLimitSecs) / 3600),
        minutes: Math.round(((l.baseLimitSecs ?? l.dailyLimitSecs) % 3600) / 60),
        period: l.period ?? "day",
        dayMins: l.daySecs?.length === 7 ? l.daySecs.map((s) => (s === null ? null : Math.round(s / 60))) : Array(7).fill(null),
        warnPct: l.warnPct,
        action: l.action,
        enabled: l.enabled,
        reach: l.reach,
        label: l.label ?? "",
        members: l.members ?? [],
      },
    });

  return (
    <>
      <PageHeader
        title="Usage Limits"
        subtitle="Daily limits reset at midnight, weekly ones on Monday. Choose whether each limit just notifies you or actually blocks the app or website."
        actions={
          !editor && (
            <Button variant="primary" onClick={openNew}>
              <Plus size={15} /> Add limit
            </Button>
          )
        }
      />
      <ErrorNote error={error ?? actionError} />
      {editor && (
        <LimitEditor
          key={editor.key}
          initial={editor.draft}
          existing={limits}
          onCancel={() => setEditor(null)}
          onDone={() => {
            setEditor(null);
            reload();
          }}
        />
      )}
      <Card>
        {limits.length === 0 ? (
          <Empty>No limits yet. Add one for an app or website you'd like to spend less time on.</Empty>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800/60">
            {limits.map((l) => (
              <LimitRow key={l.id} l={l} onEdit={() => openEdit(l)} onChange={() => { setActionError(null); reload(); }} onError={setActionError} />
            ))}
          </ul>
        )}
      </Card>
      <p className="mt-3 text-xs text-slate-500">
        {phone
          ? "A blocked app shows FocusTrack's block screen and goes to the home screen; websites are blocked by Website blocking on this phone. The phone app, emergency calls and Settings are never blocked. "
          : "Blocked apps are asked to close first (so you can save), then closed if they're still open; they're closed again if reopened. Websites are blocked by the FocusTrack browser extension. Windows tools, File Explorer and Task Manager are never blocked. "}
        How many &quot;+15 min&quot; extensions you get per day is set in Settings.
      </p>
      <div className="mt-4">
        <PauseCard />
      </div>
    </>
  );
}
