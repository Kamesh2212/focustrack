import { openPage } from "../../lib/nav";
import { profileSummary } from "../../lib/session";
import { Card } from "../ui";
import { Tile } from "./Tile";
import type { SessionForm } from "./useSessionForm";

/** Which blocking profile the session uses. */
export function BlockingCard({ form }: { form: SessionForm }) {
  const { profiles, profileId, setPicked } = form;
  return (
    <Card
      title="Blocking"
      action={
        <button type="button" onClick={() => openPage("blocking")} className="text-xs text-focus-ink hover:underline">
          Edit profiles
        </button>
      }
    >
      <div role="group" aria-label="Blocking profile" className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5">
        <Tile on={profileId === null} title="None" desc="Just a timer" onClick={() => setPicked(null)} />
        {profiles?.map((p) => (
          <Tile key={p.name} on={p.id === profileId} title={p.name} desc={profileSummary(p)} onClick={() => setPicked(p.id)} />
        ))}
      </div>
    </Card>
  );
}
