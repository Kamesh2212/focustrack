import { api } from "./api";

/**
 * For a promise whose failure can't be shown where it happens (a background
 * refresh, a save while leaving a page): `.catch(logged("Schedules: load"))`.
 * The error goes to the console and to FocusTrack's log file, never silently away.
 */
export const logged =
  (place: string) =>
  (e: unknown): void => {
    const message = String(e).replace(/^Error: /, "");
    console.warn(`[${place}]`, message);
    // If even the log can't be written, there's nowhere left to report it.
    api.logUiError(place, message).catch(() => undefined);
  };
