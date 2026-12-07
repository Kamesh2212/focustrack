/** The ring every control on the page shows when reached by keyboard. */
export const FOCUS_RING = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";

/** A bar that is at least a sliver tall when it has any time in it. */
export function barPx(secs: number, max: number, full: number): number {
  if (secs <= 0 || max <= 0) return 0;
  return Math.max(2, Math.round((secs / max) * full));
}
