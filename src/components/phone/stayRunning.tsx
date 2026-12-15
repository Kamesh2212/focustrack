// Phones: keeping Android from switching the blocker off (#155).
import { api } from "../../lib/api";
import { logged } from "../../lib/logged";
import { Button, Card, Toggle } from "../ui";
import type { useAppBlocking } from "./appBlocking";

export const HIDE_RECENTS = {
  title: "Keep FocusTrack out of Recents",
  desc: "While app blocking is on, so it can't be swiped away.",
};

/** The steps only the user can take. Without the Recents switch, locking FocusTrack there is one of them. */
export function StaySteps({ hideRecents }: { hideRecents: boolean }) {
  return (
    <>
      <ul className="ml-4 list-disc space-y-0.5">
        <li>
          Allow <b>Autostart</b> for FocusTrack.
        </li>
        <li>
          Set its <b>Battery</b> use to <b>No restrictions</b>.
        </li>
        {!hideRecents && (
          <li>
            In <b>Recents</b>: press and hold FocusTrack and tap the <b>lock</b>, so swiping apps away doesn&apos;t stop it.
          </li>
        )}
      </ul>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button size="touch" onClick={() => api.openAutostart().catch(logged("Phone: open autostart"))}>
          Autostart
        </Button>
        <Button size="touch" onClick={() => api.openAppInfo().catch(logged("Phone: open app info"))}>
          Battery
        </Button>
      </div>
    </>
  );
}

/** Phone setup: what keeps blocking running, and the Recents switch. */
export function StayRunningCard({ b }: { b: ReturnType<typeof useAppBlocking> }) {
  const hideRecents = b.st?.hideRecents ?? true;
  return (
    <Card className="space-y-3 !p-4">
      <div>
        <h2 className="text-sm">Stay running</h2>
        <p className="mt-0.5 text-xs text-muted">Stops the phone from switching blocking off (Xiaomi and similar).</p>
      </div>
      <div className="text-xs text-muted">
        <StaySteps hideRecents={hideRecents} />
      </div>
      <div className="flex min-h-13 items-center gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="text-sm">{HIDE_RECENTS.title}</h3>
          <p className="mt-0.5 text-xs text-muted">{HIDE_RECENTS.desc}</p>
        </div>
        {b.st && <Toggle touch label={HIDE_RECENTS.title} checked={hideRecents} onChange={b.setHideRecents} />}
      </div>
    </Card>
  );
}
