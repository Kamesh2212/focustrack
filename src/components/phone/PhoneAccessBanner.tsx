import { Smartphone } from "lucide-react";
import { Banner, Button } from "../ui";
import { usePhoneAccess } from "./usageAccess";

/** Dashboard banner until usage access is granted. */
export function PhoneAccessBanner() {
  const { phone, granted, open } = usePhoneAccess();
  if (!phone || granted !== false) return null;
  return (
    <Banner icon={Smartphone}>
      <div className="min-w-0 flex-1">
        <div className="font-semibold">Let FocusTrack see your screen time</div>
        <div className="text-xs opacity-80">
          Turn on <b>Usage access</b> for FocusTrack in the next screen, then come back.
        </div>
      </div>
      <div className="[&>button]:h-11">
        <Button variant="primary" onClick={open}>
          Allow
        </Button>
      </div>
    </Banner>
  );
}
