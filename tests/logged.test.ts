import { describe, expect, it, vi } from "vitest";

const logUiError = vi.fn<(place: string, message: string) => Promise<void>>(() => Promise.resolve());
vi.mock("../src/lib/api", () => ({ api: { logUiError } }));

describe("logged()", () => {
  it("sends the failure, without the Error: prefix, to the app log", async () => {
    const { logged } = await import("../src/lib/logged");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    logged("Notes: save")(new Error("disk full"));
    expect(logUiError).toHaveBeenCalledWith("Notes: save", "disk full");
    expect(warn).toHaveBeenCalledWith("[Notes: save]", "disk full");
  });

  it("never throws when even the log can't be written", async () => {
    const { logged } = await import("../src/lib/logged");
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    logUiError.mockImplementationOnce(() => Promise.reject(new Error("app gone")));
    expect(() => logged("x")("boom")).not.toThrow();
  });
});
