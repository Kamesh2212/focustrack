import { ChevronDown } from "lucide-react";
import { clock } from "../../lib/format";
import { usePhoneLayout } from "../../lib/nav";
import { heldBackLabel } from "../../lib/session";
import type { FocusStatus } from "../../lib/types";
import { Card } from "../ui";
import { BlockList } from "./BlockList";

/** What this session holds back. */
export function SessionHeldBack({ f }: { f: FocusStatus }) {
  const phone = usePhoneLayout();
  const p = f.preview;
  const count = p ? (p.mode === "allow_only" ? p.allowedApps.length + p.allowedSites.length : p.blockedApps.length + p.blockedSites.length) : 0;
  const note = !p
    ? "Nothing is blocked in this session."
    : !f.blocking
      ? "Open during this break."
      : f.paused
        ? "Pausing keeps them blocked too."
        : `Blocked until ${clock(f.planEndsAt)}.`;
  // Phones show a pill that opens to the list.
  if (phone) {
    const pill = "mx-auto flex min-h-11 w-fit max-w-full items-center gap-1.5 rounded-full bg-surface px-3.5 text-center text-xs text-muted";
    if (!p) return <p className={pill}>{note}</p>;
    return (
      <details className="group min-w-0">
        <summary className={`${pill} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}>
          {f.blocking ? heldBackLabel(p) : note}
          <ChevronDown size={14} className="shrink-0 group-open:rotate-180" aria-hidden />
        </summary>
        <Card title="Held back" className="mt-2" action={f.profileName && <span className="min-w-0 break-words text-xs text-muted">{f.profileName}</span>}>
          <p className="mb-3 text-xs text-muted">{note}</p>
          <div className="[&_button]:min-h-11">
            <BlockList preview={p} />
          </div>
        </Card>
      </details>
    );
  }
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
