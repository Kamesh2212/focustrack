import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PageContext } from "../src/lib/nav";
import { SettingsBody, type SettingsBodyProps } from "../src/pages/Settings";
import { SyncRowsView, type SyncRowsViewProps } from "../src/components/SyncSettings";
import { SettingsSearch } from "../src/components/settings/shared";
import type { Settings, SyncStatus } from "../src/lib/types";

const phone = vi.hoisted(() => ({
  granted: true as boolean | null,
  blocking: { enabled: true, running: true, canRepair: false, xiaomi: false, hideRecents: true },
  sites: { enabled: true, running: true },
}));

vi.mock("../src/lib/platform", () => ({ usePlatform: () => "android", isPhone: (p: string) => p === "android" }));
vi.mock("../src/components/phone/usageAccess", () => ({
  usePhoneAccess: () => ({ phone: true, granted: phone.granted, open: () => {} }),
}));
vi.mock("../src/components/phone/appBlocking", async (original) => ({
  ...(await original<object>()),
  useAppBlocking: () => ({
    phone: true,
    st: phone.blocking,
    on: phone.blocking.enabled,
    stopped: phone.blocking.enabled && !phone.blocking.running,
    asking: false,
    tried: false,
    repairing: false,
  }),
}));
vi.mock("../src/components/phone/siteBlocking", async (original) => ({
  ...(await original<object>()),
  useSiteBlocking: () => ({ phone: true, s: phone.sites, asking: false, error: null }),
}));

const settings: Settings = {
  paused: false,
  idleThresholdSecs: 120,
  autostart: true,
  theme: "system",
  dataDir: "/data/user/0/com.focustrack.app",
  notificationsEnabled: true,
  showQuotes: true,
  mediaCard: true,
  breakReminderMins: 60,
  websiteTracking: true,
  overridesPerDay: 2,
  goalReminder: "20:00",
  dashboardLayout: "",
};

const signedIn: SyncStatus = {
  signedIn: true,
  enabled: true,
  email: "a.very.long.address.that.should.wrap@example.com",
  server: "https://sync.example",
  deviceId: "d1",
  deviceName: "A phone with a very long name that goes on",
  state: "idle",
  lastSync: "2026-12-08 09:00:00",
  lastError: null,
  pending: 0,
  otherDevices: 2,
};
const signedOut: SyncStatus = { ...signedIn, signedIn: false, enabled: false, email: null, state: "off", lastSync: null };

const noop = () => {};
const run = async () => {};
const onPhone = (node: ReactNode, isPhone = true) =>
  renderToStaticMarkup(<PageContext.Provider value={{ page: "settings", phone: isPhone }}>{node}</PageContext.Provider>);

function page(over: Partial<SettingsBodyProps> = {}) {
  return onPhone(
    <SettingsBody
      s={settings}
      run={run}
      phone
      admin={null}
      browser={{ data: null, error: null, loading: false, reload: noop }}
      onThemeChange={noop}
      {...over}
    />,
  );
}

function sync(over: Partial<SyncRowsViewProps> = {}, query = "") {
  return onPhone(
    <SettingsSearch.Provider value={query}>
      <SyncRowsView phone s={signedIn} retention={365} reload={noop} reloadRetention={noop} {...over} />
    </SettingsSearch.Provider>,
  );
}

/** Every button, input and select in `html` that isn't at least 44px tall. */
const small = (html: string) =>
  (html.match(/<(button|select|input(?![^>]*type="(checkbox|radio)"))\b[^>]*>/g) ?? []).filter(
    (tag) => !/\b(min-)?h-11\b|\bh-12\b|h-\[52px\]/.test(tag),
  );

beforeEach(() => {
  phone.granted = true;
  phone.blocking = { enabled: true, running: true, canRepair: false, xiaomi: false, hideRecents: true };
  phone.sites = { enabled: true, running: true };
});

describe("Settings on a phone", () => {
  it("has every phone setting", () => {
    const html = page();
    for (const row of [
      "Phone screen time",
      "Track this phone",
      "Import screen time",
      "App blocking on this phone",
      "+15 min extensions a day",
      "Stay running",
      "Keep FocusTrack out of Recents",
      "Notifications",
      "Motivational quotes",
      "Break reminder</p>",
      "Goal reminder",
      "Test notification",
      "Website blocking on this phone",
      "Browser extension",
      "Data location",
      "Delete old history",
      "Clear all usage history",
      "Theme",
      "FocusTrack ",
      "Never collected: keystrokes, screenshots, window titles, full URLs or page content.",
    ])
      expect(html).toContain(row);
  });

  it("has no computer-only setting, and none that would do nothing yet", () => {
    const html = page();
    for (const row of ["Start with Windows", "Idle after", "Administrator mode", "Track websites", "Windows media card", "/data/user/0"])
      expect(html).not.toContain(row);
  });

  it("offers the break reminder on a phone and a computer", () => {
    const onDesktop = onPhone(
      <SettingsBody
        s={settings}
        run={run}
        phone={false}
        admin={null}
        browser={{ data: null, error: null, loading: false, reload: noop }}
        onThemeChange={noop}
      />,
      false,
    );
    for (const html of [page(), onDesktop]) expect(html).toContain('aria-label="Break reminder"');
    expect(page()).toContain("break and goal reminders, as phone notifications.");
    expect(onDesktop).toContain("Limit warnings, limits reached and break reminders.");
  });

  it("keeps the search and drops the group buttons", () => {
    const html = page();
    expect(html).toContain('aria-label="Search settings"');
    expect(html).not.toContain('aria-label="Settings groups"');
    const found = page({ initialQuery: "quotes" });
    expect(found).toContain("Motivational quotes");
    expect(found).not.toContain("Goal reminder");
  });

  it("has 44px targets", () => {
    expect(small(page())).toEqual([]);
    phone.granted = false;
    expect(small(page())).toEqual([]);
  });

  it("says when Android stopped the blocker, or usage access is off", () => {
    phone.blocking.running = false;
    expect(page()).toContain("Stopped by Android");
    phone.granted = false;
    const html = page();
    expect(html).toContain("Usage access is off");
    expect(html).not.toContain("Import screen time");
  });

  it("asks twice before deleting history", () => {
    const html = page();
    expect(html).toContain(">Delete…</button>");
    expect(html).toContain(">Clear…</button>");
    expect(html).not.toContain(">Delete</button>");
  });

  it("keeps the desktop's one-tap delete and section buttons on a computer", () => {
    const html = onPhone(
      <SettingsBody s={settings} run={run} phone={false} admin={null} browser={{ data: null, error: null, loading: false, reload: noop }} onThemeChange={noop} />,
      false,
    );
    expect(html).toContain(">Delete</button>");
    expect(html).toContain('aria-label="Settings groups"');
    expect(html).not.toContain("min-h-13");
  });
});

describe("account and sync on a phone", () => {
  it("shows every row with 44px targets, long names wrapping", () => {
    const html = sync();
    for (const row of ["Signed in as", "Name for this device", "Sync this device", "Last synced", "Keep synced history", "Export synced data", "Delete synced history", "Delete account", "Linked devices"])
      expect(html).toContain(row);
    expect(html).toContain("break-all");
    expect(html).toContain("removed from this phone");
    expect(html).toContain("truncate");
    expect(small(html)).toEqual([]);
    expect(small(sync({ initial: { renaming: "Desk", password: "test-password" } }))).toEqual([]);
  });

  it("signs in on a full screen with 44px targets", () => {
    const html = sync({ s: signedOut, initial: { signIn: true } });
    expect(html).toContain('aria-label="Back"');
    expect(html).toContain("Never: keystrokes");
    expect(small(html)).toEqual([]);
  });

  it("shows the recovery key with a copy button, on that screen or in the page if it was closed", () => {
    for (const signIn of [true, false]) {
      const html = sync({ initial: { signIn, recoveryKey: "FT1-KEY" } });
      expect(html).toContain("FT1-KEY");
      expect(html).toContain("Copy recovery key");
      expect(html).toContain("I&#x27;ve saved my recovery key");
      expect(html.includes('role="dialog"')).toBe(signIn);
      expect(small(html)).toEqual([]);
    }
  });

  it("keeps the sign-in screen open whatever is searched", () => {
    expect(sync({ initial: { signIn: true, recoveryKey: "FT1-KEY" } }, "zzz")).toContain("FT1-KEY");
  });
});
