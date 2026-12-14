import { PageHeader } from "../PageHeader";
import { FocusFirstRule } from "../FocusFirst";
import { PauseRule } from "../Mindful";
import { SchedulesCard } from "../Schedules";
import { SolveToUnlockRule } from "../SolveToUnlock";
import { Card } from "../ui";

/** Phones: the automatic rules on their own screen, over Guardrails. */
export function RulesScreen({ onBack, onFocusFirst, onSchedules }: { onBack: () => void; onFocusFirst: () => void; onSchedules: () => void }) {
  return (
    <div className="flex flex-col gap-3">
      <PageHeader title="Rules" back={{ label: "Back to Guardrails", onClick: onBack }} className="" />
      <Card compact>
        <FocusFirstRule onChange={onFocusFirst} />
      </Card>
      <SchedulesCard onChange={onSchedules} />
      <Card compact>
        <PauseRule />
      </Card>
      <Card compact>
        <SolveToUnlockRule />
      </Card>
    </div>
  );
}
