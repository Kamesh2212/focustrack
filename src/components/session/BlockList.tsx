import { useState } from "react";
import { AppWindow, Ban, Globe } from "lucide-react";
import type { BlockPreview } from "../../lib/types";
import { cx } from "../ui";

function Chips({ items: raw, tone }: { items: string[]; tone: "block" | "allow" }) {
  const items = [...new Set(raw)];
  const [all, setAll] = useState(false);
  const shown = all ? items : items.slice(0, 14);
  return (
    <div className="flex flex-wrap gap-1.5">
      {shown.map((x) => (
        <span
          key={x}
          className={cx(
            "rounded-full px-2 py-0.5 text-xs",
            tone === "block" ? "bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300" : "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300",
          )}
        >
          {x}
        </span>
      ))}
      {items.length > 14 && (
        <button type="button" onClick={() => setAll(!all)} className="text-xs text-indigo-600 hover:underline dark:text-indigo-400">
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
        <p className="text-slate-600 dark:text-slate-300">
          <b>Allow only:</b> everything else is blocked. Browsers stay open but only these websites load.
        </p>
        <div>
          <div className="mb-1.5 flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-slate-500"><AppWindow size={13} /> Allowed apps</div>
          {preview.allowedApps.length ? <Chips tone="allow" items={preview.allowedApps.map((a) => a.name)} /> : <span className="text-xs text-slate-500">Only your browsers</span>}
        </div>
        <div>
          <div className="mb-1.5 flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-slate-500"><Globe size={13} /> Allowed websites</div>
          <Chips tone="allow" items={preview.allowedSites} />
        </div>
        {preview.blockedApps.length > 0 && (
          <div>
            <div className="mb-1.5 flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-slate-500"><Ban size={13} /> Apps that will be closed if opened</div>
            <Chips tone="block" items={preview.blockedApps.map((a) => a.name)} />
          </div>
        )}
      </div>
    );
  }
  return (
    <div className="space-y-3 text-sm">
      <div>
        <div className="mb-1.5 flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-slate-500"><AppWindow size={13} /> Apps blocked ({preview.blockedApps.length})</div>
        {preview.blockedApps.length ? <Chips tone="block" items={preview.blockedApps.map((a) => a.name)} /> : <span className="text-xs text-slate-500">None</span>}
      </div>
      <div>
        <div className="mb-1.5 flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-slate-500"><Globe size={13} /> Websites blocked ({preview.blockedSites.length})</div>
        {preview.blockedSites.length ? <Chips tone="block" items={preview.blockedSites} /> : <span className="text-xs text-slate-500">None</span>}
      </div>
    </div>
  );
}
