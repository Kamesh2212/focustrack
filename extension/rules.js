// Which tabs FocusTrack blocks, and why. Plain functions with no browser APIs,
// so they can be tested (tests/extension.test.ts). Loaded before background.js.
globalThis.FocusTrackRules = (() => {
  /** "youtube.com" from a web address; null for anything that isn't http(s). */
  function domainOf(url) {
    try {
      const u = new URL(url);
      if (u.protocol !== "http:" && u.protocol !== "https:") return null;
      return u.hostname.replace(/^www\./, "").toLowerCase() || null;
    } catch {
      return null;
    }
  }

  /** Whether `domain` is one of `list`, or a subdomain of one. */
  function matches(domain, list) {
    return !!domain && list.some((b) => domain === b || domain.endsWith("." + b));
  }

  /**
   * Why a site is blocked now: "limit" (its usage limit is used up), "focus"
   * (a focus block list, or not on an allow-only list), or null.
   */
  function blockReason(domain, state) {
    if (matches(domain, state.blocked)) return "limit";
    if (matches(domain, state.focusBlocked)) return "focus";
    if (domain && state.focusAllowOnly && !matches(domain, state.focusAllowOnly)) return "focus";
    return null;
  }

  return { domainOf, matches, blockReason };
})();
