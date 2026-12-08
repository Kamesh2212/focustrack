import { useState } from "react";
import { api } from "../../lib/api";
import { deviceMeta } from "../../lib/devices";
import type { SyncDevice } from "../../lib/types";
import { PlatformIcon } from "../Devices";
import { Button, ConfirmButton, cx } from "../ui";
import { FOCUS_RING } from "../insights/shared";

const BADGE = "rounded-full bg-distraction-soft px-2 py-0.5 text-[11px] text-distraction-ink";

/** One device on the account, with what can be done to it from here. */
export function LinkedDeviceRow({ d, act }: { d: SyncDevice; act: (fn: () => Promise<unknown>) => void }) {
  const [name, setName] = useState<string | null>(null);
  const save = () => {
    const n = name?.trim();
    if (!n) return;
    act(() => api.syncRenameDevice(n));
    setName(null);
  };
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line py-3 text-[13px] last:border-0">
      <span className="relative shrink-0 text-muted">
        <PlatformIcon platform={d.platform} />
        <span
          className={cx("absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full ring-2 ring-surface", d.online ? "bg-ok" : "bg-line-strong")}
          title={d.online ? "Online" : "Offline"}
        />
      </span>
      <div className="min-w-0 flex-1 basis-48">
        {name === null ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="truncate font-medium">{d.name}</span>
            {d.paused && <span className={BADGE}>Tracking paused</span>}
            {d.syncDisabled && <span className={BADGE}>Sync off</span>}
          </div>
        ) : (
          <form
            className="flex flex-wrap items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            <input
              value={name}
              maxLength={40}
              autoFocus
              aria-label="New name for this device"
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => e.key === "Escape" && setName(null)}
              className={cx("h-9 w-48 rounded-xl border border-line-strong bg-sunken px-3 text-[13px]", FOCUS_RING)}
            />
            <Button variant="primary" disabled={!name.trim()} onClick={save}>
              Save
            </Button>
            <Button onClick={() => setName(null)}>Cancel</Button>
          </form>
        )}
        <div className="mt-0.5 text-xs text-muted">{deviceMeta(d)}</div>
        {d.syncError && <div className="text-xs text-distraction-ink">Sync problem: {d.syncError}</div>}
      </div>
      <div className="flex flex-wrap gap-2">
        {d.current
          ? name === null && <Button onClick={() => setName(d.name)}>Rename</Button>
          : (
            <>
              <Button onClick={() => act(() => api.syncDeviceControl(d.id, !d.paused, null))}>
                {d.paused ? "Resume tracking" : "Pause tracking"}
              </Button>
              {!d.syncDisabled && (
                <ConfirmButton
                  label="Turn sync off"
                  confirmLabel="Turn off (undo on that device)"
                  onConfirm={() => act(() => api.syncDeviceControl(d.id, null, false))}
                />
              )}
              <ConfirmButton tone="danger" label="Delete its history" confirmLabel="Delete from every device" onConfirm={() => act(() => api.syncDeleteHistory(null, d.id))} />
              <ConfirmButton tone="danger" label="Remove" confirmLabel="Remove (its history stays)" onConfirm={() => act(() => api.syncRemoveDevice(d.id))} />
            </>
          )}
      </div>
    </li>
  );
}
