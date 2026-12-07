import { describe, expect, it } from "vitest";
import { pageFrom, placeOf } from "../src/lib/nav";

describe("Insights navigation", () => {
  it("opens Overview from an old #reports address", () => {
    expect(pageFrom("reports")).toBe("overview");
  });
  it("has no Reports tab", () => {
    const ids = placeOf("overview").tabs.map((t) => t.id);
    expect(ids).toEqual(["overview", "applications", "history"]);
  });
  it("labels the tabs Overview, Apps & sites, Timeline", () => {
    expect(placeOf("overview").tabs.map((t) => t.label)).toEqual(["Overview", "Apps & sites", "Timeline"]);
  });
  it("opens Apps & sites from an old #websites address", () => {
    expect(pageFrom("websites")).toBe("applications");
    expect(pageFrom("applications")).toBe("applications");
  });
});
