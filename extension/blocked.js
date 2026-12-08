const T = globalThis.FocusTrackBlockedText;
const q = new URLSearchParams(location.search);
// Only a plain host name: it's sent to the app and opened after +15 min.
const domain = /^[a-z0-9.-]+$/i.test(q.get("d") ?? "") ? q.get("d").toLowerCase() : null;
const reason = q.get("r");
const until = q.get("until");
const site = domain || "This site";
const $ = (id) => document.getElementById(id);

if (domain) document.title = `${domain} is blocked — FocusTrack`;

/** One request to FocusTrack with the pairing token; JSON back, or throws. */
async function call(path, body) {
  const { pairToken } = await chrome.storage.local.get("pairToken");
  const res = await fetch(`${globalThis.FOCUSTRACK_API}${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      "X-FocusTrack": "1",
      ...(pairToken ? { "X-FocusTrack-Token": pairToken } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(2000),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error || "FocusTrack didn't answer");
  return data;
}

function showReason(text) {
  $("reason").textContent = text;
  $("reason").hidden = false;
}

if (reason === "focus") {
  const end = until ? new Date(until.replace(" ", "T")) : null;
  $("chip").textContent = T.focusChip(end);
  $("headline").textContent = `${site} is blocked while you focus`;
  showReason(
    end && !Number.isNaN(end.getTime())
      ? `You're in a FocusTrack focus session until ${end.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}. Distracting sites are blocked until then.`
      : "You're in a FocusTrack focus session. Distracting sites are blocked until it ends.",
  );
  $("when").textContent = "Opens again when the session ends.";
} else if (reason === "focusfirst") {
  // Focus first: solving a LeetCode problem opens the site; `why` says what stopped that.
  const why = q.get("why");
  $("chip").textContent = "Focus first";
  $("headline").textContent = `${site} is blocked by Focus first`;
  showReason("Focus first keeps distracting sites closed until you've done your focus time for today.");
  $("when").textContent = "Opens again once today's focus time is done.";
  if (why) {
    $("why-text").textContent = `No problem was started: ${why}`;
    $("why").hidden = false;
    chrome.permissions.contains({ origins: ["https://leetcode.com/*"] }).then(
      (ok) => ($("allow").hidden = ok),
      () => {},
    );
  }
} else {
  $("headline").textContent = T.headline(site, "day");
  if (domain) showLimit();
}

/** A used-up limit: which one, and +15 min if any are left today. */
async function showLimit() {
  let info;
  try {
    info = await call("/blocked", { domain });
  } catch {
    return; // not reachable: the fallback chip, headline and footer stay
  }
  const period = info.limit?.period;
  $("chip").textContent = T.chipText(info.limit);
  $("headline").textContent = T.headline(domain, period);
  $("when").textContent = T.whenText(period);
  const label = info.limit ? T.extendLabel(info.extensionsLeft, info.perDay) : null;
  const btn = $("extend");
  if (label === null) return;
  btn.textContent = label;
  btn.disabled = !(info.extensionsLeft > 0);
  btn.hidden = false;
}

$("extend").addEventListener("click", async () => {
  const btn = $("extend");
  btn.disabled = true;
  $("msg").textContent = "";
  try {
    await call("/extend", { domain });
  } catch (e) {
    $("msg").textContent = e.message;
    btn.disabled = false;
    return;
  }
  // Open it now rather than at the next heartbeat.
  try {
    const { blocked = [] } = await chrome.storage.session.get("blocked");
    const covers = (b) => domain === b || domain.endsWith("." + b);
    await chrome.storage.session.set({ blocked: blocked.filter((b) => !covers(b)) });
  } catch {
    /* the next heartbeat catches up */
  }
  location.replace(`https://${domain}/`);
});

// #32: reaching for a blocked site counts as an urge in FocusTrack's Reports.
if (domain) call("/urge", { domain, outcome: "blocked" }).catch(() => {});

// A motivational quote from FocusTrack (#49). The app keeps the list and
// avoids repeats; nothing is shown when it's off, unreachable or has none.
call("/quote")
  .then((quote) => {
    if (!quote?.text || !quote?.author) return;
    $("quote").textContent = T.quoteLine(quote);
    $("quote").hidden = false;
  })
  .catch(() => {});
