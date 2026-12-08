import { describe, expect, it } from "vitest";
import { rowMatches } from "../src/components/settings/shared";

describe("rowMatches", () => {
  it("matches everything when the query is empty or blank", () => {
    expect(rowMatches("", "Theme")).toBe(true);
    expect(rowMatches("   ", "Theme")).toBe(true);
  });

  it("matches the title, ignoring case", () => {
    expect(rowMatches("idle", "Idle after")).toBe(true);
    expect(rowMatches("IDLE", "Idle after")).toBe(true);
    expect(rowMatches("theme", "Idle after")).toBe(false);
  });

  it("matches a text description but not one that isn't text", () => {
    expect(rowMatches("keyboard", "Idle after", "No keyboard or mouse for this long.")).toBe(true);
    expect(rowMatches("keyboard", "Idle after", { type: "code" } as never)).toBe(false);
  });

  it("matches keywords", () => {
    expect(rowMatches("recovery", "Account and sync", undefined, "account sync recovery")).toBe(true);
    expect(rowMatches("zzz", "Account and sync", undefined, "account sync recovery")).toBe(false);
  });
});
