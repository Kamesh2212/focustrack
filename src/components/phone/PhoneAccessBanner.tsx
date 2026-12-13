import { Smartphone } from "lucide-react";
import { openPage } from "../../lib/nav";
import { Banner, Button } from "../ui";
import { usePhoneAccess } from "./usageAccess";

/** Dashboard banner until usage access is granted: leads to Setup. */
export function PhoneAccessBanner() {
  const { phone, granted } = usePhoneAccess();
  if (!phone || granted !== false) return null;
  return (
    <Banner icon={Smartphone}>
      <div className="min-w-0 flex-1">
        <div className="font-semibold">Let FocusTrack see your screen time</div>
        <div className="text-xs opacity-80">Set up this phone to allow it.</div>
      </div>
      <div className="[&>button]:h-11">
        <Button variant="primary" onClick={() => openPage("setup")}>
          Set up
        </Button>
      </div>
    </Banner>
  );
}
