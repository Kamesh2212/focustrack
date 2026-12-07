import { describe, expect, it } from "vitest";
import { pageFrom, placeOf } from "../src/lib/nav";

describe("Insights navigation", () => {
  it("opens Overview from an old #reports address", () => {
    expect(pageFrom("reports")).toBe("overview");
  });
  it("has no Reports tab", () => {
    const ids = placeOf("overview").tabs.map((t) => t.id);
    expect(ids).toEqual(["overview", "applications", "websites", "history"]);
  });
});
