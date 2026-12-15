import { usePhoneLayout } from "../../lib/nav";
import type { SessionMode } from "../../lib/session";
import { FocusMusicCard } from "../FocusMusic";
import { BlockingCard } from "./BlockingCard";
import { PhoneStarter } from "./PhoneStarter";
import { PlanCard } from "./PlanCard";
import { SummaryCard } from "./SummaryCard";
import { useSessionForm } from "./useSessionForm";
import { WorkCard } from "./WorkCard";

/** Set up a focus or study session and start it (#113). */
export function SessionStarter({ mode, onStarted }: { mode: SessionMode; onStarted: () => void }) {
  const phone = usePhoneLayout();
  const form = useSessionForm(mode, onStarted);
  if (phone) return <PhoneStarter form={form} />;
  return (
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
      <div className="flex min-w-0 flex-col gap-5 lg:col-span-8">
        <PlanCard form={form} />
        <WorkCard form={form} />
        <BlockingCard form={form} />
        <FocusMusicCard />
      </div>

      <aside aria-label="Summary" className="lg:sticky lg:top-6 lg:col-span-4">
        <SummaryCard form={form} />
      </aside>
    </div>
  );
}
