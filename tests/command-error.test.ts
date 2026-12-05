import { describe, expect, it } from "vitest";
import { CommandError, toCommandError } from "../src/lib/api";

describe("command errors", () => {
  it("keeps the backend's code and message", () => {
    const e = toCommandError({ code: "database", message: "Couldn't read or save FocusTrack's data (busy)" });
    expect(e).toBeInstanceOf(CommandError);
    expect(e.code).toBe("database");
    // The UI shows errors with String(e): just the message, no "Error:" prefix.
    expect(String(e)).toBe("Couldn't read or save FocusTrack's data (busy)");
  });

  it("treats anything else as a failure with its text", () => {
    expect(toCommandError("plain text")).toMatchObject({ code: "failed", message: "plain text" });
    expect(toCommandError({ code: "weird", message: "m" }).code).toBe("failed");
  });
});
