import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { UpdateInfo } from "../src/lib/types";

vi.mock("../src/lib/api", () => ({ api: {}, isTauri: false }));
vi.stubGlobal("__APP_VERSION__", "1.4.0");

const { UpdateBannerView, laterUpdate } = await import("../src/components/Updates");

const inPlace: UpdateInfo = { current: "1.3.0", version: "1.4.0", notes: null, downloadUrl: null };
const noop = () => {};
const view = (u: UpdateInfo, error: string | null = null) =>
  renderToStaticMarkup(<UpdateBannerView update={u} busy={false} error={error} onLater={noop} onInstall={noop} />);

afterEach(() => vi.unstubAllGlobals());

describe("update banner", () => {
  it("says it restarts when installing in place", () => {
    const html = view(inPlace);
    expect(html).toContain('role="status"');
    expect(html).toContain("bg-focus-soft");
    expect(html).toContain("FocusTrack 1.4.0 is ready. It restarts in a few seconds.");
    expect(html).toMatch(/h-8[^>]*>Later</);
    expect(html).toMatch(/h-8[^>]*>Install</);
    expect(html).not.toContain("you have");
  });

  it("offers a download, without the restart line, when there's a download link", () => {
    const html = view({ ...inPlace, downloadUrl: "https://example.com/ft.apk" }, "Offline");
    expect(html).toContain("FocusTrack 1.4.0 is ready.<");
    expect(html).not.toContain("restarts");
    expect(html).toContain(">Download<");
    expect(html).toContain("Offline");
  });

  it("Later stores the version and hides", () => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) });
    const hide = vi.fn<() => void>();
    laterUpdate(inPlace, hide);
    expect(store.get("ft-update-dismissed")).toBe("1.4.0");
    expect(hide).toHaveBeenCalledOnce();
  });
});
