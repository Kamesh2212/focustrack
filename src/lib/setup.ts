import type { PageId } from "./nav";

/** First run (#137): when the phone's Setup page opens by itself. */
const KEY = "ft-setup-shown";

/** Once, over Today only, on a phone that may not read screen time yet. */
export function shouldOpenSetup(s: { phone: boolean; granted: boolean; shown: boolean; page: PageId }): boolean {
  return s.phone && !s.granted && !s.shown && s.page === "dashboard";
}

export function setupShown(): boolean {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    // Can't remember it: better never to open than to open on every start.
    return true;
  }
}

export function markSetupShown() {
  try {
    localStorage.setItem(KEY, "1");
  } catch {
    // Storage is full or blocked: the banner on Today still leads there.
  }
}
