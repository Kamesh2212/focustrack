import { fmtDuration } from "../../lib/format";
import { openPage } from "../../lib/nav";
import { PRESETS, heldBackLabel, planMinutes, profileSummary } from "../../lib/session";
import { FocusMusicCard } from "../FocusMusic";
import { Card, ErrorNote, FIELD, Segmented, cx } from "../ui";
import { BlockList } from "./BlockList";
import { NumberField } from "./fields";
import { Fold } from "./Fold";
import { END_EARLY_TEXT } from "./profile";
import { AlsoRunOn, StartButton, useEndsAt } from "./SummaryCard";
import type { SessionForm } from "./useSessionForm";
import { WorkCard } from "./WorkCard";

/** New session on a phone: one column, in the order you decide things (#138). */
export function PhoneStarter({ form }: { form: SessionForm }) {
  const { profile, signedIn, others, alsoOn, setAlsoOn, error } = form;
  return (
    <div className="flex min-w-0 flex-col gap-3 [&>section]:p-4 [&_header]:mb-2">
      <Plan form={form} />
      <div className="min-w-0 [&_header]:mb-2 [&_input]:h-12 [&_select]:h-12 [&>section]:p-4">
        <WorkCard form={form} />
      </div>
      <HeldBack form={form} />
      <Card title="Ending early">
        <p className="text-sm">{END_EARLY_TEXT[profile?.endEarly ?? "allow"]}.</p>
        <p className="mt-1 text-xs text-muted">{profile ? `Set by the ${profile.name} profile.` : "With no blocking profile there is nothing to confirm."}</p>
      </Card>
      {signedIn && others.length > 0 && (
        <Card>
          <AlsoRunOn others={others} picked={alsoOn} onPicked={setAlsoOn} />
        </Card>
      )}
      <FocusMusicCard />
      <ErrorNote error={error} />
      <StartButton form={form} />
    </div>
  );
}

function Plan({ form }: { form: SessionForm }) {
  const { presetId, pickPreset, timing, editTiming } = form;
  const mins = planMinutes(timing);
  const ends = useEndsAt(mins);
  const breaks = timing.breakMins > 0 ? `Breaks ${timing.breakMins} min, long break ${timing.longBreakMins} min` : "No breaks";
  return (
    <Card title="Plan">
      <div className="[&_button]:h-11 [&_button]:px-3.5 [&_button]:text-[13px]">
        <Segmented label="Plan" value={presetId} onChange={pickPreset} options={PRESETS.map((p) => ({ value: p.id, label: p.title }))} />
      </div>
      <div className="mt-3">
        <Fold title="Rounds" desc={`${timing.focusMins} min focus · ${breaks}`} value={timing.rounds} open={presetId === "custom" || undefined}>
          <div className="grid grid-cols-2 items-end gap-3 [&_input]:h-12 [&_input]:w-full [&_label]:w-auto">
            <NumberField label="Focus block (min)" value={timing.focusMins} min={1} max={240} onChange={(focusMins) => editTiming({ focusMins })} />
            <NumberField label="Rounds" value={timing.rounds} min={1} max={12} onChange={(rounds) => editTiming({ rounds })} />
            <NumberField label="Short break (min)" value={timing.breakMins} min={0} max={60} onChange={(breakMins) => editTiming({ breakMins })} />
            <NumberField label="Long break, every 4 rounds" value={timing.longBreakMins} min={0} max={90} onChange={(longBreakMins) => editTiming({ longBreakMins })} />
          </div>
        </Fold>
      </div>
      <p className="mt-2 text-xs text-muted">
        About {fmtDuration(mins * 60)} in all · ends around {ends}
      </p>
    </Card>
  );
}

function HeldBack({ form }: { form: SessionForm }) {
  const { profiles, profile, profileId, setPicked, preview } = form;
  return (
    <Card
      title="Held back"
      action={
        <button type="button" onClick={() => openPage("blocking")} className="min-h-11 text-xs text-focus-ink hover:underline">
          Edit profiles
        </button>
      }
    >
      <label className="flex min-w-0 flex-col gap-1.5 text-xs text-muted">
        Blocking profile
        <select value={profileId ?? 0} onChange={(e) => setPicked(Number(e.target.value) || null)} className={cx(FIELD, "h-12 w-full min-w-0 truncate")}>
          <option value={0}>None, just a timer</option>
          {profiles?.map((p) => (
            <option key={p.id!} value={p.id!}>
              {p.name} · {profileSummary(p)}
            </option>
          ))}
        </select>
      </label>
      {!profile ? (
        <p className="mt-3 text-xs text-muted">No blocking: just a timer. Everything stays open.</p>
      ) : !preview ? (
        <p className="mt-3 text-xs text-muted">Working out what will be blocked…</p>
      ) : (
        <div className="mt-2">
          <Fold title={heldBackLabel(preview)} desc="Preview">
            <div className="[&_button]:min-h-11">
              <BlockList preview={preview} />
            </div>
          </Fold>
          <p className="text-xs text-muted">{profile.unblockOnBreaks ? "Opens again during breaks." : "Stays on through breaks."}</p>
        </div>
      )}
    </Card>
  );
}
