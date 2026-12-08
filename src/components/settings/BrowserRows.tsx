import { api } from "../../lib/api";
import { Toggle } from "../ui";
import { InstallSteps, browserLabel, StatusDot } from "../ExtensionStatus";
import { PairBrowsers } from "../Pairing";
import { SettingRow, type BrowserLoad, type CardProps } from "./shared";

function ago(secs: number): string {
  if (secs < 60) return "just now";
  if (secs < 3600) return `${Math.round(secs / 60)} min ago`;
  return `${Math.round(secs / 3600)} h ago`;
}

/** Website tracking and the browser extensions. Windows only. */
export function BrowserRows({ s, run, browser }: CardProps & { browser: BrowserLoad }) {
  const b = browser.data;
  return (
    <>
      <SettingRow
        title="Track websites"
        desc="Domains only, never page content. Private windows are never recorded."
        keywords="extension domains sites"
      >
        <Toggle label="Track websites" checked={s.websiteTracking} onChange={(on) => run(() => api.setWebsiteTracking(on))} />
      </SettingRow>
      <SettingRow
        title="Browser extensions"
        desc={
          b && !b.serverRunning
            ? `Not available: port ${b.port} is in use by another program.`
            : b?.browsers.length
              ? "Browsers that sent FocusTrack the site you're on."
              : "No browser has connected yet."
        }
        keywords="chrome edge firefox brave pair install"
        below={
          <div className="flex flex-col gap-3">
            {!b?.browsers.some((x) => x.connected) && <InstallSteps />}
            <PairBrowsers />
            {b && b.unprotected.length > 0 && (
              <p className="text-xs text-distraction-ink">
                Running without the extension: {b.unprotected.map(browserLabel).join(", ")}. Blocked sites stay open there unless
                sites are blocked in every browser (Blocking); during focus sessions FocusTrack closes such a browser instead.
              </p>
            )}
          </div>
        }
      >
        {!!b?.browsers.length && (
          <div className="flex flex-col items-end gap-1 text-sm">
            {b.browsers.map((x) => (
              <span key={x.browser} className="flex items-center gap-2">
                <StatusDot on={x.connected} />
                {browserLabel(x.browser)}
                <span className="text-xs text-muted">{ago(x.lastSeenSecs)}</span>
              </span>
            ))}
          </div>
        )}
      </SettingRow>
    </>
  );
}
