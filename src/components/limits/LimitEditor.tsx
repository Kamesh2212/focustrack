import { useEffect, useId, useState } from "react";
import { api } from "../../lib/api";
import { useLoad } from "../../lib/hooks";
import { usePhoneLayout } from "../../lib/nav";
import { addDays, today } from "../../lib/format";
import type { LimitAction, LimitReach, LimitStatus } from "../../lib/types";
import { usePhraseGate } from "../PhraseConfirm";
import { Button, ErrorNote, FormSection, OptionCard, Segmented, cx } from "../ui";
import { AmountPicker } from "./AmountPicker";
import { GroupEditor } from "./GroupEditor";
import { TargetPicker, type Known } from "./TargetPicker";
import { ACTIONS, FIELD, draftError, forOf, limitPayload, splitByPlace, type Draft, type LimitFor, type TargetType } from "./limit";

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
  const phone = usePhoneLayout();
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
  const places = splitByPlace(available, phone, d.reach, pick);

  const setTarget = (targetType: TargetType) => {
    if (targetType === d.targetType) return;
    setD({ ...d, targetType, targetId: null });
    setPick("");
  };

  const gate = usePhraseGate();
  // A prompt left open would save the draft as it was.
  const { cancel } = gate;
  useEffect(() => cancel(), [cancel, d, pick]);

  const save = async () => {
    setError(null);
    gate.cancel();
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
      await gate.run((phrase) => api.setLimit(limitPayload(d, group, targetId), phrase), onDone, setError);
    } catch (e) {
      setError(String(e));
    }
  };

  const action = ACTIONS.find((a) => a.value === d.action) ?? ACTIONS[0];

  const picker = (
    <TargetPicker
      targetType={d.targetType}
      editing={editing}
      pick={pick}
      onPick={setPick}
      available={places.here}
      elsewhere={places.elsewhere}
      moreElsewhere={canReach && places.hidden}
      installedOnly={installedOnly}
      lookingForInstalled={installed.loading && !installed.data}
    />
  );

  return (
    <div className={cx("@container flex min-w-0 flex-col text-sm", phone ? "gap-3" : "gap-[22px]")}>
      {!phone && <ErrorNote error={error} />}
      <FormSection label="For">
        <Segmented<LimitFor>
          touch={phone}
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
          <FormSection card={phone} label="Group name">
            <input
              value={d.label}
              onChange={(e) => setD({ ...d, label: e.target.value })}
              placeholder="e.g. Social media"
              maxLength={60}
              required
              className={cx(FIELD, "w-full", phone && "min-h-12")}
              aria-label="Group name"
            />
          </FormSection>
          <FormSection card={phone} label="First app or website">
            {!editing && (
              <div className="mb-2">
                <Segmented<TargetType> touch={phone} label="First member is a" value={d.targetType} onChange={setTarget} options={TARGET_OPTIONS} />
              </div>
            )}
            {picker}
          </FormSection>
          <FormSection card={phone} label="Also in the group">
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
        <FormSection card={phone} label={d.targetType === "app" ? "App" : "Website"}>{picker}</FormSection>
      )}

      <FormSection card={phone} label="How much">
        <AmountPicker d={d} onChange={setD} />
      </FormSection>

      <FormSection card={phone} label="When it's reached">
        {phone ? (
          <>
            <Segmented<LimitAction>
              touch
              label="When it's reached"
              value={d.action}
              onChange={(action) => setD({ ...d, action })}
              options={ACTIONS}
            />
            <p className="mt-2 text-xs leading-relaxed text-muted">{d.targetType === "app" ? action.appDesc : action.siteDesc}</p>
          </>
        ) : (
          <div role="radiogroup" aria-label="When it's reached" className="flex flex-col gap-2">
            {ACTIONS.map((a) => (
              <OptionCard key={a.value} name={`${radios}-action`} checked={d.action === a.value} onChange={() => setD({ ...d, action: a.value })} title={a.label}>
                {d.targetType === "app" ? a.appDesc : a.siteDesc}
              </OptionCard>
            ))}
          </div>
        )}
        <label className={cx("mt-3 flex items-center gap-2 text-[13px] text-muted", phone && "justify-between")}>
          Warn me at
          <select value={d.warnPct} onChange={(e) => setD({ ...d, warnPct: Number(e.target.value) })} className={cx(FIELD, "w-auto", phone ? "min-h-12" : "h-[34px]")}>
            {[50, 75, 80, 90].map((p) => (
              <option key={p} value={p}>
                {p}%
              </option>
            ))}
          </select>
        </label>
      </FormSection>

      {canReach && (
        <FormSection card={phone} label="Counts usage on">
          <ReachPicker d={d} onChange={setD} />
        </FormSection>
      )}

      {/* Phones: the error sits by Save, which is where the person is looking. */}
      {phone && <ErrorNote error={error} />}
      <div className={cx("flex gap-2", phone ? "flex-col" : "flex-wrap")}>
        <Button size={phone ? "touch" : "md"} variant="primary" onClick={save}>
          {editing ? "Save changes" : "Add limit"}
        </Button>
        <Button size={phone ? "touch" : "md"} onClick={onCancel}>
          Cancel
        </Button>
      </div>
      {gate.prompt}
    </div>
  );
}

/** Whether time on this device only, or on all synced devices, counts. */
function ReachPicker({ d, onChange }: { d: Draft; onChange: (d: Draft) => void }) {
  const phone = usePhoneLayout();
  return (
    <>
      <Segmented<LimitReach>
        touch={phone}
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
