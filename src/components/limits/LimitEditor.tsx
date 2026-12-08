import { useId, useState } from "react";
import { api } from "../../lib/api";
import { useLoad } from "../../lib/hooks";
import { addDays, fmtDuration, today } from "../../lib/format";
import type { InstalledApp, LimitReach, LimitStatus } from "../../lib/types";
import { Button, ErrorNote, FormSection, OptionCard, Segmented, cx } from "../ui";
import { AmountPicker } from "./AmountPicker";
import { GroupEditor } from "./GroupEditor";
import { ACTIONS, FIELD, draftError, forOf, limitPayload, type Draft, type LimitFor, type TargetType } from "./limit";

/** An app or site FocusTrack has seen, with its average use over the last 30 days. */
interface Known {
  id: number;
  label: string;
  secs: number;
  exe: string;
}

const TARGET_OPTIONS: { value: TargetType; label: string }[] = [
  { value: "website", label: "Website" },
  { value: "app", label: "App" },
];

/** Adds or edits a limit. A form without a frame or title: the caller puts it in a Card or a Dialog. */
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
  const [kind, setKind] = useState<LimitFor>(forOf(initial));
  const [error, setError] = useState<string | null>(null);
  const radios = useId();
  const editing = initial.targetId !== null;
  const group = kind === "group";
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

  const setTarget = (targetType: TargetType) => {
    if (targetType === d.targetType) return;
    setD({ ...d, targetType, targetId: null });
    setPick("");
  };

  const save = async () => {
    setError(null);
    const problem = draftError(d, group, pick);
    if (problem) return setError(problem);
    try {
      let targetId: number;
      if (pick.startsWith("exe:")) {
        const app = installedOnly.find((a) => a.exeName === pick.slice(4));
        if (!app) return setError("That application is no longer available.");
        targetId = await api.ensureApp(app);
      } else {
        targetId = Number(pick.slice(3));
      }
      await api.setLimit(limitPayload(d, group, targetId));
      onDone();
    } catch (e) {
      setError(String(e));
    }
  };

  const picker = (
    <TargetPicker
      targetType={d.targetType}
      editing={editing}
      pick={pick}
      onPick={setPick}
      available={available}
      installedOnly={installedOnly}
      lookingForInstalled={installed.loading && !installed.data}
    />
  );

  return (
    <div className="@container flex min-w-0 flex-col gap-[22px] text-sm">
      {error && <ErrorNote error={error} />}
      <FormSection label="For">
        <Segmented<LimitFor>
          label="For"
          value={kind}
          disabled={editing}
          onChange={(k) => {
            setKind(k);
            if (k !== "group") setTarget(k);
          }}
          options={[...TARGET_OPTIONS, { value: "group", label: "Group" }]}
        />
      </FormSection>

      {group ? (
        <>
          <FormSection label="Group name">
            <input
              value={d.label}
              onChange={(e) => setD({ ...d, label: e.target.value })}
              placeholder="e.g. Social media"
              maxLength={60}
              required
              className={cx(FIELD, "w-full")}
              aria-label="Group name"
            />
          </FormSection>
          <FormSection label="First app or website">
            {!editing && (
              <div className="mb-2">
                <Segmented<TargetType> label="First member is a" value={d.targetType} onChange={setTarget} options={TARGET_OPTIONS} />
              </div>
            )}
            {picker}
          </FormSection>
          <FormSection label="Also in the group">
            <GroupEditor
              members={d.members}
              options={[
                ...(apps.data ?? []).map((a) => ({ kind: "app" as const, key: a.exeName.toLowerCase(), name: a.name })),
                ...(sites.data ?? []).map((s) => ({ kind: "website" as const, key: s.domain.toLowerCase(), name: s.domain })),
              ]}
              onChange={(members) => setD({ ...d, members })}
            />
          </FormSection>
        </>
      ) : (
        <FormSection label={d.targetType === "app" ? "App" : "Website"}>{picker}</FormSection>
      )}

      <FormSection label="How much">
        <AmountPicker d={d} onChange={setD} />
      </FormSection>

      <FormSection label="When it's reached">
        <div role="radiogroup" aria-label="When it's reached" className="flex flex-col gap-2">
          {ACTIONS.map((a) => (
            <OptionCard key={a.value} name={`${radios}-action`} checked={d.action === a.value} onChange={() => setD({ ...d, action: a.value })} title={a.label}>
              {d.targetType === "app" ? a.appDesc : a.siteDesc}
            </OptionCard>
          ))}
        </div>
        <label className="mt-3 flex items-center gap-2 text-[13px] text-muted">
          Warn me at
          <select value={d.warnPct} onChange={(e) => setD({ ...d, warnPct: Number(e.target.value) })} className={cx(FIELD, "h-[34px] w-auto")}>
            {[50, 75, 80, 90].map((p) => (
              <option key={p} value={p}>
                {p}%
              </option>
            ))}
          </select>
        </label>
      </FormSection>

      {canReach && (
        <FormSection label="Counts usage on">
          <ReachPicker d={d} onChange={setD} />
        </FormSection>
      )}

      <div className="flex flex-wrap gap-2">
        <Button variant="primary" onClick={save}>
          {editing ? "Save changes" : "Add limit"}
        </Button>
        <Button onClick={onCancel}>Cancel</Button>
      </div>
    </div>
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
    <div>
      <select
        value={pick}
        disabled={editing}
        onChange={(e) => onPick(e.target.value)}
        className={cx(FIELD, "w-full disabled:opacity-70")}
        aria-label={targetType === "app" ? "App" : "Website"}
      >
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
      {targetType === "app" && (
        <p className="mt-2 text-xs text-muted">
          Apps list what you&apos;ve used on this PC first, then everything installed.
          {lookingForInstalled && " Looking for installed applications…"}
        </p>
      )}
      {!editing && targetType === "website" && available.length === 0 && (
        <p className="mt-2 text-xs text-muted">Websites appear here once the browser extension has recorded them.</p>
      )}
    </div>
  );
}

/** Whether time on this device only, or on all synced devices, counts. */
function ReachPicker({ d, onChange }: { d: Draft; onChange: (d: Draft) => void }) {
  return (
    <>
      <Segmented<LimitReach>
        label="Counts usage on"
        value={d.reach}
        onChange={(reach) => onChange({ ...d, reach })}
        options={[
          { value: "device", label: "This device" },
          { value: "all", label: "All my devices" },
        ]}
      />
      {d.reach === "all" && (
        <p className="mt-2 text-xs leading-relaxed text-muted">
          Time on every synced device adds up{d.targetType === "website" ? ", including the site's phone app (YouTube app for youtube.com)" : ""}.
          A device only learns about the others' time when they sync, so blocking can lag by a few minutes, and an
          offline device keeps counting its own time only.
        </p>
      )}
    </>
  );
}
