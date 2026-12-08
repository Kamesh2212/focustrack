import { describe, expect, it } from "vitest";
import { combinedSecs, deviceMeta, splitByKind } from "../src/lib/devices";
import type { SyncDevice } from "../src/lib/types";

const NOW = new Date("2026-12-07T12:00:00").getTime();

function dev(over: Partial<SyncDevice>): SyncDevice {
  return {
    id: "d2",
    name: "Study laptop",
    platform: "windows",
    appVersion: "1.3.0",
    lastSeen: null,
    online: false,
    lastActivity: null,
    paused: false,
    syncError: null,
    syncDisabled: false,
    current: false,
    ...over,
  };
}

describe("combinedSecs", () => {
  it("adds every device up", () => {
    expect(combinedSecs([{ activeSecs: 100 }, { activeSecs: 50 }, { activeSecs: 0 }])).toBe(150);
  });
  it("is 0 with no devices", () => {
    expect(combinedSecs([])).toBe(0);
  });
});

describe("splitByKind", () => {
  it("puts android and ios in phones, the rest in computers", () => {
    const r = splitByKind([
      { platform: "windows", activeSecs: 100 },
      { platform: "android", activeSecs: 30 },
      { platform: "ios", activeSecs: 20 },
      { platform: "macos", activeSecs: 10 },
    ]);
    expect(r).toEqual({ computers: 110, phones: 50 });
  });
});

describe("deviceMeta", () => {
  it("names the current device", () => {
    expect(deviceMeta(dev({ current: true, online: true }), NOW)).toBe("Windows · FocusTrack 1.3.0 · this device");
  });
  it("says online", () => {
    expect(deviceMeta(dev({ platform: "android", online: true }), NOW)).toBe("Android · FocusTrack 1.3.0 · online");
  });
  it("says when an offline device last synced", () => {
    expect(deviceMeta(dev({ lastSeen: "2026-12-07 11:54:00" }), NOW)).toBe("Windows · FocusTrack 1.3.0 · last synced 6 min ago");
  });
  it("copes with a device that never synced", () => {
    expect(deviceMeta(dev({ lastSeen: null }), NOW)).toBe("Windows · FocusTrack 1.3.0 · never synced");
  });
});
