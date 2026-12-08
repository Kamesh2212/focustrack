import { api } from "../../lib/api";
import { Button, Card, Toggle } from "../ui";
import { InstallSteps, browserLabel, StatusDot, useBrowserStatus } from "../ExtensionStatus";
import { PairBrowsers } from "../Pairing";
import { SettingRow, type CardProps } from "./shared";

function ago(secs: number): string {
  if (secs < 60) return "just now";
  if (secs < 3600) return `${Math.round(secs / 60)} min ago`;
  return `${Math.round(secs / 3600)} h ago`;
}

/** Website tracking, the browser extensions, and blocking sites in every browser. Windows only. */
export function WebsiteTrackingCard({ s, run }: CardProps) {
  const browser = useBrowserStatus();
  return (
    <Card title="Website tracking">
      <SettingRow title="Track websites" desc="Uses the FocusTrack browser extension. Only domains are recorded; private windows never are.">
        <Toggle label="Track websites" checked={s.websiteTracking} onChange={(on) => run(() => api.setWebsiteTracking(on))} />
      </SettingRow>
      <SettingRow
        title="Browser extensions"
        desc={
          browser.data && !browser.data.serverRunning
            ? `Not available: port ${browser.data.port} is in use by another program.`
            : browser.data?.browsers.length
              ? undefined
              : "No browser has connected yet."
        }
      >
        <div className="flex flex-col items-end gap-1 text-sm">
          {browser.data?.browsers.map((b) => (
            <span key={b.browser} className="flex items-center gap-2">
              <StatusDot on={b.connected} />
              {browserLabel(b.browser)}
              <span className="text-xs text-slate-500">{ago(b.lastSeenSecs)}</span>
            </span>
          ))}
        </div>
      </SettingRow>
      {!browser.data?.browsers.some((b) => b.connected) && (
        <div className="pb-3">
          <InstallSteps />
        </div>
      )}
      <PairBrowsers />
      {browser.data && browser.data.unprotected.length > 0 && (
        <p className="pt-2 text-xs text-amber-700 dark:text-amber-400">
          Running without the extension: {browser.data.unprotected.map(browserLabel).join(", ")}. Blocked sites stay open there
          unless sites are blocked in every browser (below); during focus sessions FocusTrack closes such a browser instead.
        </p>
      )}
      {browser.data?.systemBlocking.stale && (
        <div className="mt-2 flex flex-wrap items-center gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100">
          <span className="min-w-0 flex-1">
            Some sites are still blocked in every browser from an earlier block (FocusTrack didn&apos;t stop cleanly).
            Removing them needs administrator permission once.
          </span>
          <Button onClick={() => run(async () => { await api.clearSiteBlocks(); browser.reload(); }, "Sites unblocked.")}>Unblock them</Button>
        </div>
      )}
      {browser.data && (
        <SettingRow
          title="Block websites in every browser"
          desc={
            !browser.data.systemBlocking.elevated
              ? "Needs Administrator mode (above). Then blocked sites can't open in any browser, private windows included, even without the extension."
              : browser.data.systemBlocking.error
                ? browser.data.systemBlocking.error
                : browser.data.systemBlocking.enabled
                  ? browser.data.systemBlocking.sites > 0
                    ? `On: ${browser.data.systemBlocking.sites} site${browser.data.systemBlocking.sites === 1 ? "" : "s"} blocked in every browser right now. A page already open keeps working until you reload it.`
                    : "On: blocked sites can't open in any browser, private windows included. Nothing is blocked right now."
                  : "Off: only browsers with the extension block sites."
          }
        >
          <Toggle
            label="Block websites in every browser"
            checked={browser.data.systemBlocking.enabled}
            onChange={(on) => run(async () => { await api.setSystemSiteBlocking(on); browser.reload(); })}
          />
        </SettingRow>
      )}
    </Card>
  );
}
