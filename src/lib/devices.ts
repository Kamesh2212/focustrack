import type { SyncDevice } from "./types";

/** Platforms counted as phones (and tablets). */
export const MOBILE_PLATFORMS = ["android", "ios"];

export function isMobile(platform: string): boolean {
  return MOBILE_PLATFORMS.includes(platform);
}

/** Every device's time added up. */
export function combinedSecs(devices: { activeSecs: number }[]): number {
  return devices.reduce((s, d) => s + d.activeSecs, 0);
}

/** A device's part of the combined time, in whole percent. */
export function sharePct(secs: number, combined: number): number {
  return combined > 0 ? Math.round((secs / combined) * 100) : 0;
}

/** Time on computers and on phones. */
export function splitByKind(devices: { platform: string; activeSecs: number }[]): { computers: number; phones: number } {
  let computers = 0;
  let phones = 0;
  for (const d of devices) {
    if (isMobile(d.platform)) phones += d.activeSecs;
    else computers += d.activeSecs;
  }
  return { computers, phones };
}

/** "6 min ago", "just now", "never" for a "YYYY-MM-DD HH:MM:SS" or ISO time. */
export function since(t: string | null, now: number = Date.now()): string {
  if (!t) return "never";
  const ms = now - new Date(t.replace(" ", "T")).getTime();
  if (Number.isNaN(ms)) return t;
  if (ms < 60_000) return "just now";
  if (ms < 3_600_000) return `${Math.round(ms / 60_000)} min ago`;
  if (ms < 86_400_000) return `${Math.round(ms / 3_600_000)} h ago`;
  return `${Math.round(ms / 86_400_000)} days ago`;
}

const PLATFORM_NAMES: Record<string, string> = { windows: "Windows", android: "Android", ios: "iOS", macos: "macOS", linux: "Linux" };

export function platformName(platform: string): string {
  return PLATFORM_NAMES[platform] ?? platform;
}

/** "Windows · FocusTrack 1.3.0 · online", "… · last synced 6 min ago" or "… · this device". */
export function deviceMeta(d: SyncDevice, now: number = Date.now()): string {
  const state = d.current ? "this device" : d.online ? "online" : d.lastSeen ? `last synced ${since(d.lastSeen, now)}` : "never synced";
  return `${platformName(d.platform)} · FocusTrack ${d.appVersion} · ${state}`;
}
