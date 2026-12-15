import { api } from "../../lib/api";
import { useLoad } from "../../lib/hooks";
import { usePhoneLayout } from "../../lib/nav";
import type { FocusStatus } from "../../lib/types";
import { Card, cx } from "../ui";

/** The devices in a session started on several (#71). */
export function RunningOn({ f }: { f: FocusStatus }) {
  const phone = usePhoneLayout();
  const devices = useLoad(() => api.syncDevices(), [f.run?.id]);
  const ids = f.run?.devices ?? [];
  const all = ids.includes("*");
  const list = (devices.data ?? []).filter((d) => d.current || all || ids.includes(d.id));
  return (
    <Card compact={phone} title="Running on">
      <ul className="flex flex-col gap-3 text-[13px]">
        {list.map((d) => (
          <li key={d.id} className="flex items-center gap-3">
            <span className={cx("h-2 w-2 shrink-0 rounded-full", d.current || d.online ? "bg-ok" : "bg-distraction")} aria-hidden />
            <span className="flex-1">{d.name}</span>
            <span className="text-xs text-muted">{d.current ? "this device" : d.online ? "online" : "joins on next sync"}</span>
          </li>
        ))}
      </ul>
      {f.run?.joined && <p className="mt-3 text-xs text-muted">Started on {f.run.origin}.</p>}
    </Card>
  );
}
