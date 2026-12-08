import { openPage } from "../../lib/nav";
import type { BrowserStatus } from "../../lib/types";
import { browserLabel } from "../ExtensionStatus";
import { cx } from "../ui";
import { FOCUS_RING } from "../insights/shared";

function Dot({ tone }: { tone: "ok" | "warn" }) {
  return <span aria-hidden className={cx("h-[7px] w-[7px] shrink-0 rounded-full", tone === "ok" ? "bg-ok" : "bg-distraction")} />;
}

/** Which browsers have the FocusTrack extension, in one line (desktop only). */
export function ExtensionStrip({ status }: { status: BrowserStatus | null }) {
  if (!status) return null;
  const connected = status.browsers.filter((b) => b.connected);
  return (
    <div
      aria-label="Browser extension"
      className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-[14px] bg-surface px-3.5 py-2.5 text-[13px]"
    >
      {!status.serverRunning && (
        <span className="flex items-center gap-1.5 text-distraction-ink">
          <Dot tone="warn" />
          The browser connection could not start: port {status.port} is in use by another program.
        </span>
      )}
      {connected.map((b) => (
        <span key={b.browser} className="flex items-center gap-1.5">
          <Dot tone="ok" />
          {browserLabel(b.browser)} connected
        </span>
      ))}
      {status.unprotected.map((b) => (
        <span key={b} className="flex min-w-0 items-center gap-1.5 text-muted">
          <Dot tone="warn" />
          {browserLabel(b)} runs without the extension, so its sites aren&apos;t tracked or blocked
        </span>
      ))}
      {status.serverRunning && connected.length === 0 && status.unprotected.length === 0 && (
        <span className="flex items-center gap-1.5 text-muted">
          <Dot tone="warn" />
          No browser extension connected yet
        </span>
      )}
      <button
        type="button"
        onClick={() => openPage("settings")}
        className={cx("ml-auto rounded text-[13px] font-medium text-focus-ink hover:underline", FOCUS_RING)}
      >
        Pair a browser
      </button>
    </div>
  );
}
