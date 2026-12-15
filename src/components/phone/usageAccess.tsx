import { useState } from "react";
import { api } from "../../lib/api";
import { logged } from "../../lib/logged";
import { isPhone, usePlatform } from "../../lib/platform";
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
