import { useState } from "react";
import { api } from "../../lib/api";
import { useBackToClose, useLoad } from "../../lib/hooks";
import type { GoalStatus } from "../../lib/types";
import { GoalDialog } from "../goals/GoalDialog";
import { Button, Card, Meter } from "../ui";

/** The phone's daily session goal, changed in the goal editor (#139). */
export function SessionGoalCard({ goal, onSaved }: { goal?: GoalStatus; onSaved: () => void }) {
  const reminder = useLoad(() => api.settings(), []).data?.goalReminder ?? "";
  const [editing, setEditing] = useState(false);
  // Back closes the editor, not the page.
  const sheet = useBackToClose(() => setEditing(false));
  const status = !goal ? "Not set" : !goal.enabled ? "Off" : `${goal.current} of ${goal.target} today`;
  return (
    <Card compact>
      <div className="flex min-h-[52px] items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm">Daily session goal</p>
          <p className="text-xs text-muted">{status}</p>
        </div>
        <Button
          size="touch"
          onClick={() => {
            sheet.show();
            setEditing(true);
          }}
        >
          {goal ? "Change" : "Set goal"}
        </Button>
      </div>
      {goal?.enabled && <Meter label="Daily session goal" pct={(goal.current / goal.target) * 100} tone={goal.current >= goal.target ? "ok" : "focus"} />}
      {editing && (
        <GoalDialog
          goal={goal}
          newKind="min_focus_sessions"
          reminder={reminder}
          onClose={sheet.back}
          onSaved={() => {
            sheet.back();
            onSaved();
          }}
        />
      )}
    </Card>
  );
}
