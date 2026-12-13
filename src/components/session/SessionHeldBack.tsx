import { clock } from "../../lib/format";
import type { FocusStatus } from "../../lib/types";
import { Card } from "../ui";
import { BlockList } from "./BlockList";

/** What this session holds back. */
export function SessionHeldBack({ f }: { f: FocusStatus }) {
  const p = f.preview;
  const count = p ? (p.mode === "allow_only" ? p.allowedApps.length + p.allowedSites.length : p.blockedApps.length + p.blockedSites.length) : 0;
  const note = !p
    ? "Nothing is blocked in this session."
    : !f.blocking
      ? "Open during this break."
      : f.paused
        ? "Pausing keeps them blocked too."
        : `Blocked until ${clock(f.planEndsAt)}.`;
  return (
    <Card title="Held back" action={f.profileName && <span className="text-xs text-muted">{f.profileName}</span>}>
      <div className="flex items-center gap-5">
        {p && (
          <div>
            <p className="font-display text-[26px] font-semibold">{count}</p>
            <p className="text-xs text-muted">{p.mode === "allow_only" ? "allowed" : "apps and sites"}</p>
          </div>
        )}
        <p className="text-xs leading-relaxed text-muted">{note}</p>
      </div>
      {p && (
        <div className="mt-3.5">
          <BlockList preview={p} />
        </div>
      )}
    </Card>
  );
}
