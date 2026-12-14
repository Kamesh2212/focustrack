import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { api } from "../../lib/api";
import { useLoad } from "../../lib/hooks";
import { openPage, usePhoneLayout } from "../../lib/nav";
import { Card, ErrorNote, cx } from "../ui";
import { FOCUS_RING } from "../insights/shared";
import { LinkedDeviceRow } from "./LinkedDeviceRow";

const LINK = cx("rounded text-xs text-focus-ink hover:underline", FOCUS_RING);

function SettingsLink() {
  const phone = usePhoneLayout();
  return (
    <button type="button" className={cx(LINK, phone && "h-11")} onClick={() => openPage("settings")}>
      Account &amp; sync
    </button>
  );
}

/** Devices on the sync account: rename this one; pause, stop syncing, clear or remove the others (#66, #120). */
export function LinkedDevices({ signedIn, settingsLink = true }: { signedIn: boolean; settingsLink?: boolean }) {
  const { data, error: loadError, reload, loading } = useLoad(() => (signedIn ? api.syncDevices() : Promise.resolve([])), [signedIn]);
  const [error, setError] = useState<string | null>(null);
  const phone = usePhoneLayout();
  const act = (fn: () => Promise<unknown>) => {
    setError(null);
    fn()
      .catch((e) => setError(String(e)))
      .finally(reload);
  };
  const action = (
    <div className="flex items-center gap-3">
      {settingsLink && <SettingsLink />}
      {signedIn && (
        <button type="button" onClick={reload} aria-label="Refresh devices" className={cx("rounded text-muted hover:bg-sunken", phone ? "flex h-11 w-11 items-center justify-center" : "p-1", FOCUS_RING)}>
          <RefreshCw size={14} className={cx(loading && "animate-spin")} />
        </button>
      )}
    </div>
  );
  return (
    <Card compact={phone} title="Linked devices" action={action}>
      {!signedIn ? (
        <p className="text-sm text-muted">Sync is off, so only this device is shown.</p>
      ) : (
        <>
          <ErrorNote error={error ?? loadError} />
          <ul aria-label="Devices on this account">
            {(data ?? []).map((d) => (
              <LinkedDeviceRow key={d.id} d={d} act={act} />
            ))}
            {data && data.length === 0 && <li className="py-3 text-sm text-muted">No devices yet.</li>}
          </ul>
          <p className="mt-3 text-xs text-muted">
            Changes reach a device the next time it syncs (about once a minute when online). Removing a device keeps its
            history; deleting its history removes it from the server and every device.
          </p>
        </>
      )}
    </Card>
  );
}
