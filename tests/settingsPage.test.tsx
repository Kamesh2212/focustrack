import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { GROUPS, SettingsBody, type SettingsBodyProps } from "../src/pages/Settings";
import { SettingsNav } from "../src/components/settings/SettingsNav";
import type { BrowserStatus, Settings } from "../src/lib/types";

const s: Settings = {
  paused: false,
  idleThresholdSecs: 120,
  autostart: true,
  theme: "system",
  dataDir: "C:\\Users\\you\\AppData\\Roaming\\com.focustrack.app",
  notificationsEnabled: true,
  showQuotes: true,
  mediaCard: true,
  breakReminderMins: 60,
  websiteTracking: true,
  overridesPerDay: 2,
  goalReminder: "20:00",
  dashboardLayout: "",
};

const browserStatus = {
  serverRunning: true,
  port: 47321,
  browsers: [],
  unprotected: [],
  systemBlocking: { enabled: false, elevated: false, error: null, sites: 0, stale: false },
} as unknown as BrowserStatus;

const noop = () => {};
const run = async () => {};

function render(over: Partial<SettingsBodyProps> = {}) {
  return renderToStaticMarkup(
    <SettingsBody
      s={s}
      run={run}
      phone={false}
      admin={{ elevated: false, enabled: false, needsAdmin: [], needsRepair: false }}
      browser={{ data: browserStatus, error: null, loading: false, reload: noop }}
      onThemeChange={noop}
      {...over}
    />,
  );
}

/** The markup of one group, from its section to the next. */
function group(html: string, id: string): string {
  const start = html.indexOf(`id="settings-${id}"`);
  expect(start).toBeGreaterThan(-1);
  const next = html.indexOf("data-settings-group=", start + 40);
  return html.slice(start, next === -1 ? undefined : next);
}

describe("settings page", () => {
  it("shows the eight groups in order, each a labelled section", () => {
    const html = render();
    const ids = [...html.matchAll(/data-settings-group="([a-z]+)"/g)].map((m) => m[1]);
    expect(ids).toEqual(["tracking", "blocking", "notifications", "browsers", "sync", "privacy", "appearance", "updates"]);
    expect(GROUPS.map((g) => g.title)).toEqual([
      "Tracking",
      "Blocking",
      "Notifications",
      "Browsers and websites",
      "Account and sync",
      "Privacy and data",
      "Appearance",
      "Updates",
    ]);
    expect(html).toContain('aria-labelledby="settings-tracking-title"');
    expect(html).toContain('id="settings-tracking-title"');
  });

  it("puts limit extensions, administrator mode and every-browser blocking in Blocking", () => {
    const blocking = group(render(), "blocking");
    expect(blocking).toContain("+15 min extensions a day");
    expect(blocking).toContain('aria-label="+15 min extensions a day"');
    expect(blocking).toContain("Administrator mode");
    expect(blocking).toContain("Block websites in every browser");
    expect(group(render(), "tracking")).not.toContain("extensions a day");
  });

  it("uses switches with role and state, labelled with the row title", () => {
    const html = render();
    expect(html).toMatch(/role="switch" aria-checked="true" aria-label="Track my computer usage"/);
    expect(html).toMatch(/role="switch" aria-checked="false" aria-label="Block websites in every browser"/);
  });

  it("keeps the privacy wording for website tracking", () => {
    expect(group(render(), "browsers")).toContain("Domains only, never page content");
  });

  it("hides the Windows-only rows on phones", () => {
    const html = render({ phone: true, admin: null, browser: { data: null, error: null, loading: false, reload: noop } });
    expect(html).not.toContain("Start with Windows");
    expect(html).not.toContain("Administrator mode");
    expect(html).not.toContain("Track websites");
    expect(group(html, "tracking")).toContain("data-setting-block");
    expect(group(html, "notifications")).toContain("Goal reminder");
  });
});

describe("settings search", () => {
  it("keeps only matching rows", () => {
    const html = render({ initialQuery: "IDLE" });
    expect(html).toContain("Idle after");
    expect(html).not.toContain("Theme");
    expect(html).not.toContain("Start with Windows");
    expect(html).not.toContain("FocusTrack records only");
  });

  it("draws Account and sync from its own rows, with one heading", () => {
    const sync = group(render(), "sync");
    expect(sync).not.toContain("data-setting-block");
    expect(sync.split("Account and sync").length - 1).toBe(1);
    expect(sync).not.toContain("Account &amp; Sync");
  });

  it("renders no rows when nothing matches", () => {
    expect(render({ initialQuery: "zzz" })).not.toContain('data-setting-row="true"');
    expect(render()).toContain('data-setting-row="true"');
  });
});

describe("administrator warning", () => {
  const admin = { elevated: false, enabled: false, needsAdmin: ["Genshin Impact"], needsRepair: false };

  it("names the games and offers Administrator mode, above the groups", () => {
    const html = render({ admin });
    expect(html).toContain("FocusTrack couldn&#x27;t close Genshin Impact because it runs as administrator.");
    expect(html).toContain("Turn on Administrator mode");
    expect(html.indexOf("Genshin Impact because")).toBeLessThan(html.indexOf('data-settings-group="tracking"'));
  });

  it("uses the plural for several games", () => {
    expect(render({ admin: { ...admin, needsAdmin: ["A", "B"] } })).toContain("close A, B because they run as administrator.");
  });

  it("is hidden when running as administrator, on phones and with nothing to close", () => {
    expect(render({ admin: { ...admin, elevated: true } })).not.toContain("couldn&#x27;t close");
    expect(render({ admin: { ...admin, needsAdmin: [] } })).not.toContain("couldn&#x27;t close");
    expect(render({ admin, phone: true })).not.toContain("couldn&#x27;t close");
  });
});

describe("settings nav", () => {
  it("marks the current group and uses buttons, not links", () => {
    const html = renderToStaticMarkup(
      <SettingsNav groups={[...GROUPS]} current="blocking" onPick={noop} query="" onQuery={noop} />,
    );
    expect(html).not.toContain("<a ");
    expect(html.match(/<button/g)).toHaveLength(8);
    expect(html).toMatch(/aria-current="true"[^>]*>Blocking</);
    expect(html.match(/aria-current/g)).toHaveLength(1);
    expect(html).toContain('aria-label="Search settings"');
  });
});
