import { describe, expect, it } from "vitest";
import { pageFrom, placeOf } from "../src/lib/nav";

describe("Insights navigation", () => {
  it("opens Overview from an old #reports address", () => {
    expect(pageFrom("reports")).toBe("overview");
  });
  it("has no Reports tab", () => {
    const ids = placeOf("overview").tabs.map((t) => t.id);
    expect(ids).toEqual(["overview", "applications", "history", "devices"]);
  });
  it("labels the tabs Overview, Apps & sites, Timeline, Devices", () => {
    expect(placeOf("overview").tabs.map((t) => t.label)).toEqual(["Overview", "Apps & sites", "Timeline", "Devices"]);
  });
  it("opens Devices from #devices, as the last Insights tab", () => {
    expect(pageFrom("devices")).toBe("devices");
    expect(placeOf("devices").id).toBe("insights");
    expect(placeOf("devices").tabs.at(-1)?.id).toBe("devices");
  });
  it("opens Apps & sites from an old #websites address", () => {
    expect(pageFrom("websites")).toBe("applications");
    expect(pageFrom("applications")).toBe("applications");
  });
});

describe("Guardrails navigation", () => {
  it("opens Guardrails from an old #limits address", () => {
    expect(pageFrom("limits")).toBe("blocking");
    expect(pageFrom("blocking")).toBe("blocking");
  });
  it("has one tab, Guardrails", () => {
    expect(placeOf("blocking").tabs).toEqual([{ id: "blocking", label: "Guardrails" }]);
  });
});
