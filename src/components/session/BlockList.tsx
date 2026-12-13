import { useState } from "react";
import { AppWindow, Ban, Globe } from "lucide-react";
import type { BlockPreview } from "../../lib/types";
import { usePhoneLayout } from "../../lib/nav";
import { cx } from "../ui";

function Chips({ items: raw, tone }: { items: string[]; tone: "block" | "allow" }) {
  const items = [...new Set(raw)];
  const [all, setAll] = useState(false);
  const phone = usePhoneLayout();
  const shown = all ? items : items.slice(0, 14);
  return (
    <div className="flex flex-wrap gap-1.5">
      {shown.map((x) => (
        <span
          key={x}
          className={cx(
            "rounded-full px-2.5 py-1 text-xs",
            tone === "block" ? "bg-sunken text-muted" : "bg-ok-soft text-ok-ink",
          )}
        >
          {x}
        </span>
      ))}
      {items.length > 14 && (
        <button type="button" onClick={() => setAll(!all)} className={cx("text-xs text-focus-ink hover:underline", phone && "min-h-11")}>
          {all ? "Show less" : `+${items.length - 14} more`}
        </button>
      )}
    </div>
  );
}

/** "These apps and websites will be blocked" — shown before and during a session. */
export function BlockList({ preview }: { preview: BlockPreview }) {
  if (preview.mode === "allow_only") {
    return (
      <div className="space-y-3 text-sm">
        <p className="text-muted">
          <b>Allow only:</b> everything else is blocked. Browsers stay open but only these websites load.
        </p>
        <div>
          <div className="mb-1.5 flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-muted"><AppWindow size={13} /> Allowed apps</div>
          {preview.allowedApps.length ? <Chips tone="allow" items={preview.allowedApps.map((a) => a.name)} /> : <span className="text-xs text-muted">Only your browsers</span>}
        </div>
        <div>
          <div className="mb-1.5 flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-muted"><Globe size={13} /> Allowed websites</div>
          <Chips tone="allow" items={preview.allowedSites} />
        </div>
        {preview.blockedApps.length > 0 && (
          <div>
            <div className="mb-1.5 flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-muted"><Ban size={13} /> Apps that will be closed if opened</div>
            <Chips tone="block" items={preview.blockedApps.map((a) => a.name)} />
          </div>
        )}
      </div>
    );
  }
  return (
    <div className="space-y-3 text-sm">
      <div>
        <div className="mb-1.5 flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-muted"><AppWindow size={13} /> Apps blocked ({preview.blockedApps.length})</div>
        {preview.blockedApps.length ? <Chips tone="block" items={preview.blockedApps.map((a) => a.name)} /> : <span className="text-xs text-muted">None</span>}
      </div>
      <div>
        <div className="mb-1.5 flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-muted"><Globe size={13} /> Websites blocked ({preview.blockedSites.length})</div>
        {preview.blockedSites.length ? <Chips tone="block" items={preview.blockedSites} /> : <span className="text-xs text-muted">None</span>}
      </div>
    </div>
  );
}
