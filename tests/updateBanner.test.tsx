import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { UpdateInfo } from "../src/lib/types";

const installUpdate = vi.hoisted(() => vi.fn<(onProgress: (p: number) => void) => Promise<void>>());
vi.mock("../src/lib/api", () => ({ api: { installUpdate }, isTauri: false }));
vi.stubGlobal("__APP_VERSION__", "1.4.0");

const { UpdateBannerView, laterUpdate, runInstall } = await import("../src/components/Updates");

const inPlace: UpdateInfo = { current: "1.3.0", version: "1.4.0", notes: null, downloadUrl: null };
const noop = () => {};
const view = (u: UpdateInfo, error: string | null = null) =>
  renderToStaticMarkup(<UpdateBannerView update={u} busy={false} error={error} onLater={noop} onInstall={noop} onBrowser={noop} />);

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
    expect(html).toContain(">Update<");
    expect(html).toContain(">Open in browser<");
    expect(html).toContain("Offline");
  });

  it("shows the download's progress, then an error with the browser as the way out", () => {
    const phone = { ...inPlace, downloadUrl: "https://example.com/ft.apk" };
    const busy = renderToStaticMarkup(
      <UpdateBannerView update={phone} busy percent={40} error={null} onLater={noop} onInstall={noop} onBrowser={noop} />,
    );
    expect(busy).toContain("Downloading… 40%");
    expect(busy).not.toContain("Open in browser");
    expect(view(inPlace, "Offline")).not.toContain("Open in browser");
  });

  it("downloads in the app, forwarding progress and failures", async () => {
    const show = { busy: vi.fn<(b: boolean) => void>(), percent: vi.fn<(p: number | null) => void>(), error: vi.fn<(e: string | null) => void>() };
    installUpdate.mockImplementationOnce(async (onProgress) => onProgress(55));
    await runInstall(show);
    expect(show.percent).toHaveBeenLastCalledWith(55);
    expect(show.error).toHaveBeenLastCalledWith(null);
    expect(show.busy.mock.calls).toEqual([[true], [false]]);
    installUpdate.mockRejectedValueOnce("Allow FocusTrack to install its updates, then tap Update again.");
    await runInstall(show);
    expect(show.error).toHaveBeenLastCalledWith("Allow FocusTrack to install its updates, then tap Update again.");
    expect(show.busy).toHaveBeenLastCalledWith(false);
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
