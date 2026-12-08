// The blocked page's words (#125). Plain functions with no browser APIs, so
// they can be tested (tests/blockedText.test.ts). Loaded before blocked.js.
globalThis.FocusTrackBlockedText = (() => {
  /** 3600 -> "1h", 2700 -> "45m", 5400 -> "1h 30m". */
  function fmtLimit(secs) {
    const mins = Math.max(0, Math.round(secs / 60));
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    if (!h) return `${m}m`;
    return m ? `${h}h ${m}m` : `${h}h`;
  }

  /** The chip for a used-up limit; `limit` is null when the app didn't say which. */
  function chipText(limit) {
    const kind = limit?.period === "week" ? "Weekly limit reached" : "Daily limit reached";
    if (!limit) return kind;
    const where = limit.reach === "device" ? "this device" : "all devices";
    return `${kind} · ${fmtLimit(limit.limitSecs)} on ${where}`;
  }

  /** The chip during a focus session; `end` is a Date or null. */
  function focusChip(end) {
    if (!end || Number.isNaN(end.getTime())) return "Focus session";
    const two = (n) => String(n).padStart(2, "0");
    return `Focus session · until ${two(end.getHours())}:${two(end.getMinutes())}`;
  }

  function headline(domain, period) {
    return `${domain} is done for ${period === "week" ? "this week" : "today"}`;
  }

  /** When a used-up limit opens again: never leave someone without a way back. */
  function whenText(period) {
    return period === "week" ? "Opens again on Monday." : "Opens again at midnight.";
  }

  /** The +15 min button's label, or null to hide it (extending is off). */
  function extendLabel(left, perDay) {
    if (!(perDay > 0)) return null;
    return left > 0 ? `+15 min · ${left} of ${perDay} left today` : "No +15 min left today";
  }

  /** The quote as one line: “text” · Author. */
  function quoteLine(q) {
    return `“${q.text}” · ${q.author}`;
  }

  return { fmtLimit, chipText, focusChip, headline, whenText, extendLabel, quoteLine };
})();
