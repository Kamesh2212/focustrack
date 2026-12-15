import { Smartphone } from "lucide-react";
import { openPage } from "../../lib/nav";
import { Banner, Button } from "../ui";
import { ProtectionWarning, protectionOff, useProtection } from "./protection";
import { usePhoneAccess } from "./usageAccess";

/** Dashboard banner: protection that was switched off, else (until usage access is granted) a way to Setup. */
export function PhoneAccessBanner() {
  const { phone, granted } = usePhoneAccess();
  const protection = useProtection();
  if (protectionOff(protection.data)) return <ProtectionWarning off={protection.data.off} onFixed={protection.reload} />;
  if (!phone || granted !== false) return null;
  return (
    <Banner icon={Smartphone} tone="distraction">
      <div className="min-w-0 flex-1">
        <div className="font-semibold">Let FocusTrack see your screen time</div>
        <div className="text-xs opacity-80">Set up this phone to allow it.</div>
      </div>
      <Button size="touch" variant="primary" onClick={() => openPage("setup")}>
        Set up
      </Button>
    </Banner>
  );
}
