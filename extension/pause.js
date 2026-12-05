// The pause page (#32): before a site in a distracting category, a short
// breathing pause. "Not now" closes the tab; continuing lets the site be for a
// while (as set in FocusTrack). Each answer is counted as an urge in the app.

const q = new URLSearchParams(location.search);
const domain = q.get("d") ?? "";
const site = q.get("s") ?? domain;
const target = q.get("u") ?? "";
const secs = Math.min(60, Math.max(3, Number(q.get("t")) || 10));
const allowMins = Math.min(120, Math.max(1, Number(q.get("a")) || 15));

document.getElementById("domain").textContent = domain || "this site";
document.title = `Pause before ${domain} — FocusTrack`;

/** Only real web pages may be opened from here. */
function safeTarget() {
  try {
    const u = new URL(target);
    return u.protocol === "http:" || u.protocol === "https:" ? u.href : null;
  } catch {
    return null;
  }
}

async function report(outcome) {
  try {
    const { pairToken } = await chrome.storage.local.get("pairToken");
    await fetch(`${globalThis.FOCUSTRACK_API}/urge`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-FocusTrack": "1",
        ...(pairToken ? { "X-FocusTrack-Token": pairToken } : {}),
      },
      body: JSON.stringify({ domain, outcome }),
      signal: AbortSignal.timeout(2000),
    });
  } catch {
    /* the app isn't reachable: nothing to count */
  }
}

const open = document.getElementById("open");
let left = secs;
const tick = () => {
  if (left > 0) {
    open.textContent = `You can open it in ${left} s`;
    left -= 1;
    setTimeout(tick, 1000);
  } else {
    open.disabled = false;
    open.textContent = `Open ${domain} for ${allowMins} min`;
    document.getElementById("phase").textContent = "Your call";
  }
};
tick();

document.getElementById("back").addEventListener("click", async () => {
  await report("resisted");
  const tab = await chrome.tabs.getCurrent().catch(() => null);
  if (tab?.id != null) chrome.tabs.remove(tab.id).catch(() => {});
  else history.back();
});

open.addEventListener("click", async () => {
  const url = safeTarget();
  const { pauseAllowed = {} } = await chrome.storage.session.get("pauseAllowed");
  pauseAllowed[site] = Date.now() + allowMins * 60_000;
  await chrome.storage.session.set({ pauseAllowed });
  await report("opened");
  if (url) location.replace(url);
  else history.back();
});
