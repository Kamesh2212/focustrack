import { PageHeader } from "../components/ui";
import { FocusFirstCard } from "../components/FocusFirst";
import { SchedulesCard } from "../components/Schedules";
import { PauseCard } from "../components/Mindful";
import { SolveToUnlockCard } from "../components/SolveToUnlock";
import { ProfileManager } from "../components/session/ProfileManager";

/** Settings → Focus & blocking (#95): what blocks, and when. */
export default function Blocking() {
  return (
    <>
      <PageHeader title="Focus & blocking" subtitle="What gets blocked, and when." />
      <div className="grid grid-cols-1 gap-4">
        <ProfileManager />
        <FocusFirstCard />
        <SolveToUnlockCard />
        <SchedulesCard />
        <PauseCard />
      </div>
    </>
  );
}
