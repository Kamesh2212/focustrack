import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { SettingsSearch } from "../src/components/settings/shared";
import { SyncRowsView, canRename, renameKey, runAction, type SyncRowsViewProps } from "../src/components/SyncSettings";
import type { SyncStatus } from "../src/lib/types";

const signedIn: SyncStatus = {
  signedIn: true,
  enabled: true,
  email: "a.very.long.address.that.should.wrap@example.com",
  server: "https://sync.example",
  deviceId: "d1",
  deviceName: "Home PC",
  state: "idle",
  lastSync: "2026-12-08 09:00:00",
  lastError: null,
  pending: 0,
  otherDevices: 1,
};

const signedOut: SyncStatus = { ...signedIn, signedIn: false, enabled: false, email: null, state: "off", lastSync: null, otherDevices: 0 };

const noop = () => {};

function render(over: Partial<SyncRowsViewProps> = {}, query = "") {
  return renderToStaticMarkup(
    <SettingsSearch.Provider value={query}>
      <SyncRowsView s={signedIn} retention={365} reload={noop} reloadRetention={noop} {...over} />
    </SettingsSearch.Provider>,
  );
}

/** Row titles in the order they render. */
function titles(html: string): string[] {
  return [...html.matchAll(/data-setting-row="true"[^>]*>.*?<p class="text-sm">([^<]+)<\/p>/g)].map((m) => m[1]);
}

const ROWS = [
  "Signed in as",
  "Name for this device",
  "Sync this device",
  "Last synced",
  "Keep synced history",
  "Export synced data",
  "Delete synced history",
  "Delete account",
  "Linked devices",
];

describe("account and sync, signed in", () => {
  it("shows every row in order", () => {
    expect(titles(render())).toEqual(ROWS);
  });

  it("shows the email, the sign-out note and no old card title", () => {
    const html = render();
    expect(html).toContain("break-all");
    expect(html).toContain(signedIn.email);
    expect(html).toContain("Signing out keeps this device");
    expect(html).toContain("Sign out");
    expect(html).not.toContain("Account &amp; Sync");
    expect(html).toContain("Devices page");
  });

  it("disables Sync now while sync is off", () => {
    const on = render();
    const off = render({ s: { ...signedIn, enabled: false } });
    const syncNow = (h: string) => h.slice(h.lastIndexOf("<button", h.indexOf("Sync now")), h.indexOf("Sync now"));
    expect(syncNow(on)).not.toContain('disabled=""');
    expect(syncNow(off)).toContain('disabled=""');
  });

  it("renames inline: input with a 40 character limit, Save off when blank", () => {
    const html = render({ initial: { renaming: "Desk" } });
    expect(html).toContain('maxLength="40"');
    expect(html).toContain('value="Desk"');
    const blank = render({ initial: { renaming: "   " } });
    const save = blank.slice(blank.lastIndexOf("<button", blank.indexOf(">Save<")), blank.indexOf(">Save<"));
    expect(save).toContain('disabled=""');
  });

  it("maps Enter to save and Escape to cancel", () => {
    expect(renameKey("Enter")).toBe("save");
    expect(renameKey("Escape")).toBe("cancel");
    expect(renameKey("a")).toBeNull();
    expect(canRename("")).toBe(false);
    expect(canRename("  ")).toBe(false);
    expect(canRename("Desk")).toBe(true);
  });

  it("offers deleting the account only once a password is typed", () => {
    expect(render()).not.toContain("Delete account…");
    expect(render({ initial: { password: "secret" } })).toContain("Delete account…");
  });
});

describe("account and sync search", () => {
  const cases: [string, string][] = [
    ["export", "Export synced data"],
    ["retention", "Keep synced history"],
    ["keep synced", "Keep synced history"],
    ["delete account", "Delete account"],
    ["sign out", "Signed in as"],
  ];
  for (const [q, row] of cases)
    it(`"${q}" shows only ${row}`, () => {
      expect(titles(render({}, q))).toEqual([row]);
    });

  it('"rename" shows this device\'s name, and Linked devices, whose description says Rename', () => {
    expect(titles(render({}, "rename"))).toEqual(["Name for this device", "Linked devices"]);
  });
});

describe("account and sync feedback", () => {
  it("words a finished export and a failed call", async () => {
    expect(await runAction(async () => "Saved to C:\\export.json")).toEqual({ note: "Saved to C:\\export.json", error: null });
    expect(await runAction(async () => Promise.reject("server said no"))).toEqual({ note: null, error: "server said no" });
    expect(await runAction(async () => {})).toEqual({ note: null, error: null });
  });

  it("shows the note and the error above the rows, even when the search hides every row", () => {
    const html = render({ initial: { note: "Saved to C:\\export.json", error: "server said no" } }, "zzz");
    expect(html).toContain("Saved to C:\\export.json");
    expect(html).toContain("server said no");
    expect(titles(html)).toEqual([]);
  });
});

describe("account and sync, signed out", () => {
  it("shows the sign-in block and no rows", () => {
    const html = render({ s: signedOut });
    expect(html).toContain("End-to-end encrypted.");
    expect(html).not.toContain("Signed in as");
    expect(html).toContain("data-setting-block");
  });

  it("opens the sign-in window from a button on desktop", () => {
    const html = render({ s: signedOut });
    expect(html).toContain("Sign in or create account");
    expect(html).not.toContain('type="password"');
  });

  it("offers sign-in as a row on a phone, and the form on its own screen", () => {
    const row = render({ s: signedOut, phone: true });
    expect(row).not.toContain("Sign in or create account");
    expect(row).not.toContain('type="password"');
    expect(titles(row)).toEqual(["Sync your devices"]);
    expect(row).toContain(">Sign in</button>");
    const screen = render({ s: signedOut, phone: true, initial: { signIn: true } });
    expect(screen).toContain('role="dialog"');
    expect(screen).toContain("Sync your devices");
    expect(screen).toContain('type="password"');
    expect(screen).toContain('role="group" aria-label="Account"');
  });

  it("uses only design tokens, no legacy colour classes", () => {
    for (const html of [render(), render({ s: signedOut }), render({ initial: { recoveryKey: "K", note: "n", error: "e", renaming: "x" } })])
      expect(html).not.toMatch(/(^|[^a-z])(slate|indigo|emerald|rose|amber)-/);
  });

  it("treats a server sign-out as signed out", () => {
    expect(render({ s: { ...signedIn, state: "signed_out", lastError: "session ended" } })).toContain("session ended");
  });

  it("shows the recovery key until Done", () => {
    const html = render({ s: signedIn, initial: { recoveryKey: "FT1-KEY" } });
    expect(html).toContain("FT1-KEY");
    expect(html).toContain("Save your recovery key");
    expect(html).not.toContain("Signed in as");
  });
});
