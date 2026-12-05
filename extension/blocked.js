const q = new URLSearchParams(location.search);
const domain = q.get("d");
const reason = q.get("r");
const until = q.get("until");

if (domain) {
  document.getElementById("domain").textContent = domain;
  document.title = `${domain} is blocked — FocusTrack`;
}

if (reason === "focus") {
  const end = until ? new Date(until.replace(" ", "T")) : null;
  document.getElementById("headline-rest").textContent = " is blocked while you focus";
  document.getElementById("reason").textContent = end
    ? `You're in a FocusTrack focus session until ${end.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}. Distracting sites are blocked until then.`
    : "You're in a FocusTrack focus session. Distracting sites are blocked until it ends.";
  document.getElementById("how").textContent = "To end the session early, open FocusTrack → Productivity → Focus.";
}

// Focus first: solving a LeetCode problem opens the site; `why` says what stopped that.
if (reason === "focusfirst") {
  const why = q.get("why");
  document.getElementById("headline-rest").textContent = " is blocked by Focus first";
  document.getElementById("reason").textContent = "Focus first keeps distracting sites closed until you've done your focus time for today.";
  document.getElementById("how").textContent = "With Solve to unlock on (FocusTrack → Profile → Settings → Focus & blocking), a LeetCode problem opens instead, and solving it opens this site for a while.";
  if (why) {
    document.getElementById("why-text").textContent = `No problem was started: ${why}`;
    document.getElementById("why").hidden = false;
    chrome.permissions.contains({ origins: ["https://leetcode.com/*"] }).then(
      (ok) => (document.getElementById("allow").hidden = ok),
      () => {},
    );
  }
}

// #32: reaching for a blocked site counts as an urge in FocusTrack's Reports.
(async () => {
  if (!domain) return;
  try {
    const { pairToken } = await chrome.storage.local.get("pairToken");
    await fetch(`${globalThis.FOCUSTRACK_API}/urge`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-FocusTrack": "1",
        ...(pairToken ? { "X-FocusTrack-Token": pairToken } : {}),
      },
      body: JSON.stringify({ domain, outcome: "blocked" }),
      signal: AbortSignal.timeout(2000),
    });
  } catch {
    /* not reachable */
  }
})();

// A motivational quote from FocusTrack (#49). The app keeps the list and
// avoids repeats; nothing is shown when it's off, unreachable or has none.
(async () => {
  try {
    const { pairToken } = await chrome.storage.local.get("pairToken");
    const res = await fetch(`${globalThis.FOCUSTRACK_API}/quote`, {
      headers: { "X-FocusTrack": "1", ...(pairToken ? { "X-FocusTrack-Token": pairToken } : {}) },
      signal: AbortSignal.timeout(2000),
    });
    if (!res.ok) return;
    const q = await res.json();
    if (!q || !q.text || !q.author) return;
    document.getElementById("quote-text").textContent = `“${q.text}”`;
    document.getElementById("quote-author").textContent = `— ${q.author}`;
    document.getElementById("quote").hidden = false;
  } catch {
    /* no quote */
  }
})();
