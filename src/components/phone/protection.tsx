import { ShieldAlert } from "lucide-react";
import { api } from "../../lib/api";
import { useLoad } from "../../lib/hooks";
import { logged } from "../../lib/logged";
import { usePlatform } from "../../lib/platform";
import type { Protection } from "../../lib/types";
import { Banner, Button } from "../ui";

const NAMES: Record<Protection["off"][number], string> = {
  apps: "app blocking",
  usage: "usage access",
  sites: "website blocking",
};

/** Phones: blocking that was switched off outside FocusTrack. Re-read every few seconds and on return. */
export function useProtection() {
  const phone = usePlatform() === "android";
  const { data, reload } = useLoad(() => (phone ? api.phoneProtection() : Promise.resolve(null)), [phone], 5000);
  return { phone, data, reload };
}

/** Whether there is something to warn about (and the user wants to hear it). */
export function protectionOff(p: Protection | null): p is Protection {
  return !!p && p.reminders && p.off.length > 0;
}

/** Turns the first one back on: its Android screen, or for websites FocusTrack's own switch. */
export async function turnBackOn(first: Protection["off"][number]) {
  if (first === "apps") await api.openPhoneBlocking();
  else if (first === "usage") await api.openUsageAccess();
  else await api.setPhoneSiteBlocking(true);
}

export function ProtectionWarning({ off, onFixed }: { off: Protection["off"]; onFixed: () => void }) {
  const names = off.map((o) => NAMES[o]).join(", ");
  return (
    <Banner icon={ShieldAlert} tone="distraction">
      <div role="alert" className="min-w-0 flex-1">
        <div className="font-semibold">Protection is off</div>
        <div className="text-xs opacity-80">Switched off: {names}.</div>
      </div>
      <Button size="touch" variant="primary" onClick={() => turnBackOn(off[0]).then(onFixed).catch(logged("Phone: turn protection on"))}>
        Turn on
      </Button>
    </Banner>
  );
}

/** The banner on Guardrails; nothing while all is well. */
export function ProtectionBanner() {
  const { data, reload } = useProtection();
  return protectionOff(data) ? <ProtectionWarning off={data.off} onFixed={reload} /> : null;
}
