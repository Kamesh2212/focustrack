import { fmtDuration } from "../../lib/format";
import { PRESETS, planMinutes } from "../../lib/session";
import { Card } from "../ui";
import { NumberField } from "./fields";
import { Tile } from "./Tile";
import type { SessionForm } from "./useSessionForm";

/** The plan: a preset, or your own lengths and rounds. */
export function PlanCard({ form }: { form: SessionForm }) {
  const { presetId, pickPreset, timing, editTiming } = form;
  return (
    <Card title="Plan">
      <div role="group" aria-label="Plan" className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {PRESETS.map((p) => (
          <Tile key={p.id} on={presetId === p.id} title={p.title} desc={p.desc} onClick={() => pickPreset(p.id)} />
        ))}
      </div>
      <div className="mt-3.5 flex flex-wrap items-end gap-4 rounded-2xl bg-sunken p-3.5">
        <NumberField label="Focus block (min)" value={timing.focusMins} min={1} max={240} onChange={(focusMins) => editTiming({ focusMins })} />
        <NumberField label="Short break (min)" value={timing.breakMins} min={0} max={60} onChange={(breakMins) => editTiming({ breakMins })} />
        <NumberField label="Long break, every 4 rounds" value={timing.longBreakMins} min={0} max={90} onChange={(longBreakMins) => editTiming({ longBreakMins })} />
        <NumberField label="Rounds" value={timing.rounds} min={1} max={12} onChange={(rounds) => editTiming({ rounds })} />
        <span className="pb-2.5 text-xs text-muted">about {fmtDuration(planMinutes(timing) * 60)} in all</span>
      </div>
    </Card>
  );
}
