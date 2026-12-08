import { FocusFirstRule } from "../FocusFirst";
import { SolveToUnlockRule } from "../SolveToUnlock";
import { PauseRule } from "../Mindful";
import { Card } from "../ui";

/** Automatic rules: Focus first, Solve to unlock (computers only) and Pause before distractions, split by lines. */
export function RulesCard({ onChange }: { onChange?: () => void }) {
  return (
    <Card title="Automatic rules">
      <div className="flex flex-col divide-y divide-line [&>*]:py-3.5 [&>*:first-child]:pt-0 [&>*:last-child]:pb-0">
        <FocusFirstRule onChange={onChange} />
        <SolveToUnlockRule />
        <PauseRule />
      </div>
    </Card>
  );
}
