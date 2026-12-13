import { useState } from "react";
import { api } from "../../lib/api";
import { logged } from "../../lib/logged";
import { isPhone, usePlatform } from "../../lib/platform";
import { Button, Card } from "../ui";
import { useOnReturn } from "./useOnReturn";

/**
 * Phones: whether FocusTrack may read screen time (Android "Usage access"),
 * re-checked and imported whenever the app comes back to the front.
 */
export function usePhoneAccess(): { phone: boolean; granted: boolean | null; open: () => void } {
  const p = usePlatform();
  const phone = isPhone(p);
  const [granted, setGranted] = useState<boolean | null>(null);

  useOnReturn(phone, () => {
    api
      .phoneUsageAccess()
      .then((g) => {
        setGranted(g);
        if (g) api.importPhoneUsage().catch(logged("Phone: import usage"));
      })
      .catch(() => setGranted(false));
  });

  return {
    phone,
    granted,
    open: () => {
      api.openUsageAccess().catch(logged("Phone: open usage access"));
    },
  };
}

const WHY =
  "Android only shares which app is open and for how long — never what you do in it. FocusTrack keeps this on your phone and, if you sign in, syncs it end-to-end encrypted with your other devices.";


/** Settings card on phones. */
export function PhoneAccessCard() {
  const { phone, granted, open } = usePhoneAccess();
  if (!phone) return null;
  return (
    <Card title="Phone screen time">
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <div className="max-w-xl">
          <div className="font-medium">{granted ? "Usage access is on" : "Usage access is off"}</div>
          <div className="mt-0.5 text-xs text-slate-500">{WHY}</div>
        </div>
        <Button onClick={open}>{granted ? "Manage" : "Turn on"}</Button>
      </div>
    </Card>
  );
}
