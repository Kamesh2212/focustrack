import { useState } from "react";
import { api } from "../../lib/api";
import { useLoad } from "../../lib/hooks";
import { addDays, fmtDuration, today } from "../../lib/format";
import type { InstalledApp, LimitReach, LimitStatus } from "../../lib/types";
import { Button, Card, ErrorNote, Segmented, cx } from "../ui";
import { AmountPicker } from "./AmountPicker";
import { GroupEditor } from "./GroupEditor";
import { ACTIONS, FIELD, type Draft, type TargetType } from "./limit";

/** An app or site FocusTrack has seen, with its average use over the last 30 days. */
interface Known {
  id: number;
  label: string;
  secs: number;
  exe: string;
}

/** Adds or edits a limit. */
export function LimitEditor({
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
  const known: Known[] =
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
          <TargetPicker
            targetType={d.targetType}
            editing={editing}
            pick={pick}
            onPick={setPick}
            available={available}
            installedOnly={installedOnly}
            lookingForInstalled={installed.loading && !installed.data}
          />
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
          <AmountPicker d={d} onChange={setD} />
          <label className="flex items-center gap-2 text-sm">
            <span className="text-slate-500">Warn me at</span>
            <select value={d.warnPct} onChange={(e) => setD({ ...d, warnPct: Number(e.target.value) })} className={FIELD}>
              {[50, 75, 80, 90].map((p) => (
                <option key={p} value={p}>
                  {p}%
                </option>
              ))}
            </select>
          </label>
          <ActionPicker d={d} onChange={setD} />
          {canReach && <ReachPicker d={d} onChange={setD} />}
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

function KnownOption({ o }: { o: Known }) {
  return (
    <option value={`id:${o.id}`}>
      {o.label} {o.secs > 0 ? `· ${fmtDuration(o.secs / 30)}/day avg` : ""}
    </option>
  );
}

/** Which app or website the limit is for. */
function TargetPicker({
  targetType,
  editing,
  pick,
  onPick,
  available,
  installedOnly,
  lookingForInstalled,
}: {
  targetType: TargetType;
  editing: boolean;
  pick: string;
  onPick: (pick: string) => void;
  available: Known[];
  installedOnly: InstalledApp[];
  lookingForInstalled: boolean;
}) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block text-slate-500">{targetType === "app" ? "Application" : "Website"}</span>
      <select value={pick} disabled={editing} onChange={(e) => onPick(e.target.value)} className={cx(FIELD, "w-full")}>
        <option value="">Choose…</option>
        {targetType === "app" ? (
          <>
            {available.length > 0 && (
              <optgroup label="Used on this PC">
                {available.map((o) => (
                  <KnownOption key={o.id} o={o} />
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
          available.map((o) => <KnownOption key={o.id} o={o} />)
        )}
      </select>
      {targetType === "app" && lookingForInstalled && (
        <span className="mt-1 block text-xs text-slate-500">Looking for installed applications…</span>
      )}
      {!editing && targetType === "website" && available.length === 0 && (
        <span className="mt-1 block text-xs text-slate-500">Websites appear here once the browser extension has recorded them.</span>
      )}
    </label>
  );
}

/** What happens at the limit. */
function ActionPicker({ d, onChange }: { d: Draft; onChange: (d: Draft) => void }) {
  return (
    <fieldset className="text-sm">
      <legend className="mb-1.5 text-slate-500">When the limit is reached</legend>
      <div className="space-y-1.5">
        {ACTIONS.map((a) => (
          <label key={a.value} className="flex cursor-pointer items-start gap-2">
            <input type="radio" name="limit-action" checked={d.action === a.value} onChange={() => onChange({ ...d, action: a.value })} className="mt-1" />
            <span>
              <span className="font-medium">{a.label}</span>
              <span className="block text-xs text-slate-500">{d.targetType === "app" ? a.appDesc : a.siteDesc}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Whether time on this device only, or on all synced devices, counts. */
function ReachPicker({ d, onChange }: { d: Draft; onChange: (d: Draft) => void }) {
  return (
    <div className="text-sm">
      <span className="mb-1 block text-slate-500">Counts usage on</span>
      <Segmented<LimitReach>
        value={d.reach}
        onChange={(reach) => onChange({ ...d, reach })}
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
  );
}
