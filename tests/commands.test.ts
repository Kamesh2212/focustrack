import { describe, expect, it } from "vitest";
import { matchCommands, type Command } from "../src/lib/commands";

const cmd = (label: string, hint: string, searchOnly = false): Command => ({ id: label, label, hint, searchOnly, run: () => {} });

const ALL = [
  cmd("Today", "Today"),
  cmd("Limits", "Guardrails"),
  cmd("Start a 50 min focus session", "action"),
  cmd("youtube.com", "Website", true),
  cmd("Edit youtube.com limit", "Guardrails"),
  cmd("YouTube", "App", true),
];

describe("Ctrl K matching", () => {
  it("lists pages and actions, not every app and site, before anything is typed", () => {
    expect(matchCommands(ALL, "  ").map((c) => c.label)).toEqual(["Today", "Limits", "Start a 50 min focus session", "Edit youtube.com limit"]);
  });

  it("puts labels that start with the text first, then labels that contain it", () => {
    expect(matchCommands(ALL, "yout").map((c) => c.label)).toEqual(["youtube.com", "YouTube", "Edit youtube.com limit"]);
  });

  it("needs every word, in the label or the hint", () => {
    expect(matchCommands(ALL, "limit guardrails").map((c) => c.label)).toEqual(["Limits", "Edit youtube.com limit"]);
    expect(matchCommands(ALL, "focus 90")).toEqual([]);
  });

  it("returns at most max", () => {
    expect(matchCommands(ALL, "e", 2)).toHaveLength(2);
  });
});
