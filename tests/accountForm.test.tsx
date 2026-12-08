import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { AccountForm, submitAccount, type AccountApi, type AccountFields } from "../src/components/account/AccountForm";
import { AccountWindowView, accountWindow, closeAccount } from "../src/pages/Account";
import { api } from "../src/lib/api";
import type { SyncStatus } from "../src/lib/types";

const status: SyncStatus = {
  signedIn: false,
  enabled: false,
  email: null,
  server: null,
  deviceId: "d1",
  deviceName: "Home PC",
  state: "off",
  lastSync: null,
  lastError: null,
  pending: 0,
  otherDevices: 0,
};

const fields: AccountFields = { server: "https://sync.example", email: "me@example.com", password: "secret-pass-1", confirm: "secret-pass-1", name: "Home PC" };

function calls() {
  return {
    syncSignIn: vi.fn<AccountApi["syncSignIn"]>(async () => {}),
    syncSignUp: vi.fn<AccountApi["syncSignUp"]>(async () => "FT1-RECOVERY"),
  } satisfies AccountApi;
}

const noop = () => {};

describe("account form", () => {
  it("shows Confirm password only when creating an account", () => {
    const signIn = renderToStaticMarkup(<AccountForm status={status} onDone={noop} />);
    const create = renderToStaticMarkup(<AccountForm status={status} onDone={noop} initial={{ mode: "up" }} />);
    expect(signIn).not.toContain("Confirm password");
    expect(signIn).toContain(">Sign in</button>");
    expect(create).toContain("Confirm password");
    expect(create).toContain("at least 10 characters");
    expect(create).toContain(">Create account</button>");
    expect(create).toMatch(/role="group" aria-label="Account"/);
    expect(create).toMatch(/aria-pressed="true"[^>]*>Create account/);
  });

  it("fills in the device name and the hosted server", () => {
    const html = renderToStaticMarkup(<AccountForm status={status} onDone={noop} />);
    expect(html).toContain('value="Home PC"');
    expect(html).toContain("sslip.io");
  });

  it("stops mismatched passwords before the api", async () => {
    const c = calls();
    const out = await submitAccount("up", { ...fields, confirm: "other" }, c);
    expect(out).toEqual({ error: "The passwords don't match" });
    expect(c.syncSignUp).not.toHaveBeenCalled();
    expect(c.syncSignIn).not.toHaveBeenCalled();
  });

  it("signs in with the fields and has no recovery key", async () => {
    const c = calls();
    const out = await submitAccount("in", { ...fields, confirm: "" }, c);
    expect(c.syncSignIn).toHaveBeenCalledWith("https://sync.example", "me@example.com", "secret-pass-1", "Home PC");
    expect(out).toEqual({ recoveryKey: null });
  });

  it("creates the account and returns its recovery key", async () => {
    const c = calls();
    expect(await submitAccount("up", fields, c)).toEqual({ recoveryKey: "FT1-RECOVERY" });
    expect(c.syncSignUp).toHaveBeenCalledWith("https://sync.example", "me@example.com", "secret-pass-1", "Home PC");
  });

  it("words a failed call as an error", async () => {
    const c = { ...calls(), syncSignIn: vi.fn<AccountApi["syncSignIn"]>(async () => Promise.reject(new Error("Wrong email or password"))) };
    expect(await submitAccount("in", fields, c)).toEqual({ error: "Error: Wrong email or password" });
  });

  it("shows the recovery key and only finishes on Done", () => {
    const onDone = vi.fn<() => void>();
    const html = renderToStaticMarkup(<AccountForm status={status} onDone={onDone} initial={{ recoveryKey: "FT1-KEY" }} />);
    expect(html).toContain("FT1-KEY");
    expect(html).toContain("Save your recovery key");
    expect(html).not.toContain("Email");
    expect(onDone).not.toHaveBeenCalled();
  });

  it("shows an error", () => {
    expect(renderToStaticMarkup(<AccountForm status={status} onDone={noop} initial={{ error: "The passwords don't match" }} />)).toContain(
      "The passwords don&#x27;t match",
    );
  });
});

describe("sign-in window", () => {
  it("closing with the X goes through the notifying finish, then closes", async () => {
    const order: string[] = [];
    const notify = vi.spyOn(accountWindow, "notifyMain").mockImplementation(async () => void order.push("notify"));
    const close = vi.spyOn(api, "closeAccountWindow").mockImplementation(async () => void order.push("close"));
    await closeAccount();
    expect(order).toEqual(["notify", "close"]);
    notify.mockRestore();
    close.mockRestore();
  });

  it("has a draggable bar with Close, the title and the encryption note", () => {
    const html = renderToStaticMarkup(<AccountWindowView status={status} onClose={noop} onDone={noop} />);
    expect(html).toContain("data-tauri-drag-region");
    expect(html).toContain('aria-label="Close"');
    expect(html).toContain("Sync your devices");
    expect(html).toContain("End-to-end encrypted. Your password unlocks your data; the server can&#x27;t read it or reset it.");
  });

  it("uses only design tokens, no legacy colour classes", () => {
    for (const initial of [undefined, { mode: "up" as const, error: "e", serverOpen: true }, { recoveryKey: "K" }])
      expect(renderToStaticMarkup(<AccountWindowView status={status} onClose={noop} onDone={noop} initial={initial} />)).not.toMatch(
        /(^|[^a-z])(slate|indigo|emerald|rose|amber|gray|zinc)-/,
      );
  });
});
