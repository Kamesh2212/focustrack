// FocusTrack browser extension (Chrome, Edge, Brave, Opera, Vivaldi, Firefox).
//
// Sends ONLY the active tab's domain (e.g. "youtube.com") to the FocusTrack
// desktop app on this computer. Never full URLs, page titles or content.
// Private/incognito tabs are never reported.

// Chrome runs this as a service worker; Firefox loads config.js first itself.
if (typeof importScripts === "function" && !globalThis.FOCUSTRACK_API) importScripts("config.js");
const BASE = globalThis.FOCUSTRACK_API;
const API = `${BASE}/heartbeat`;

function browserFamily() {
  const ua = navigator.userAgent;
  if (/Firefox\//.test(ua)) return "firefox";
  const brands = (navigator.userAgentData?.brands ?? []).map((b) => b.brand);
  if (brands.some((b) => /Edge/.test(b)) || /Edg\//.test(ua)) return "edge";
  if (brands.includes("Brave") || navigator.brave) return "brave";
  if (brands.some((b) => /Opera/.test(b)) || /OPR\//.test(ua)) return "opera";
  if (brands.some((b) => /Vivaldi/.test(b))) return "vivaldi";
  return "chrome";
}

const BROWSER = browserFamily();

function domainOf(url) {
  try {
    const u = new URL(url);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    return u.hostname.replace(/^www\./, "").toLowerCase() || null;
  } catch {
    return null;
  }
}

function matches(domain, list) {
  return !!domain && list.some((b) => domain === b || domain.endsWith("." + b));
}

async function blockState() {
  const s = await chrome.storage.session.get(["blocked", "focusBlocked", "focusAllowOnly", "focusEndsAt", "pause"]);
  return {
    blocked: Array.isArray(s.blocked) ? s.blocked : [],
    focusBlocked: Array.isArray(s.focusBlocked) ? s.focusBlocked : [],
    focusAllowOnly: Array.isArray(s.focusAllowOnly) ? s.focusAllowOnly : null,
    focusEndsAt: s.focusEndsAt ?? null,
    pause: s.pause && Array.isArray(s.pause.sites) ? s.pause : null,
  };
}

/**
 * #32: sites in distracting categories get a short breathing pause first,
 * unless the user chose to open the site in the last few minutes.
 */
async function pauseFirst(tab, domain, pause) {
  if (!pause || !domain) return;
  const site = pause.sites.find((s) => domain === s || domain.endsWith("." + s));
  if (!site) return;
  const { pauseAllowed = {} } = await chrome.storage.session.get("pauseAllowed");
  if ((pauseAllowed[site] ?? 0) > Date.now()) return;
  const q = new URLSearchParams({ d: domain, s: site, u: tab.url, t: String(pause.secs), a: String(pause.allowMins) });
  await chrome.tabs.update(tab.id, { url: chrome.runtime.getURL(`pause.html?${q}`) });
}

/** Redirects a tab to the blocked page if its site is over its limit or blocked for focus. */
async function enforce(tab, state) {
  if (!tab || tab.id == null || tab.incognito) return;
  const domain = domainOf(tab.url ?? "");
  let reason = null;
  if (matches(domain, state.blocked)) reason = "limit";
  else if (matches(domain, state.focusBlocked)) reason = "focus";
  // "Allow only" sessions: any site not on the list is blocked.
  else if (domain && state.focusAllowOnly && !matches(domain, state.focusAllowOnly)) reason = "focus";
  if (!reason) return pauseFirst(tab, domain, state.pause);
  const q = new URLSearchParams({ d: domain, r: reason });
  if (reason === "focus" && state.focusEndsAt) q.set("until", state.focusEndsAt);
  // Focus first (no session, so no end time): solve a LeetCode problem to open
  // the site. When that can't start, the blocked page says why.
  if (reason === "focus" && !state.focusEndsAt) {
    q.set("r", "focusfirst");
    const why = await unlockSite(tab, domain);
    if (!why) return;
    q.set("why", why);
  }
  await chrome.tabs.update(tab.id, { url: chrome.runtime.getURL(`blocked.html?${q}`) });
}

/** Where a tab is or is about to be (its pending address while it loads). */
const headedTo = (t) => t?.pendingUrl || t?.url || "";

/**
 * Takes the tab to the problem. Chrome can turn this down (another navigation
 * replaced it, or it swapped in a tab it had loaded ahead): then whichever tab
 * shows the site now is moved, and only with none a new tab opens. Never
 * throws: the problem is already running, whatever happens to the tab.
 */
async function openProblem(tab, domain, url) {
  try {
    await chrome.tabs.update(tab.id, { url });
    return;
  } catch {
    /* tried again below */
  }
  const tabs = await chrome.tabs.query({}).catch(() => []);
  if (tabs.some((t) => headedTo(t) === url)) return; // already on its way
  const site = tabs.find((t) => t.active && domainOf(headedTo(t)) === domain) ?? tabs.find((t) => domainOf(headedTo(t)) === domain);
  try {
    if (site) return void (await chrome.tabs.update(site.id, { url }));
  } catch {
    /* a new tab below */
  }
  await chrome.tabs.create({ url, active: true }).catch(() => {});
}

/** Tab id → its unlock. Kept a little after it ends, so the events of the tab's own move don't ask again. */
const unlocking = new Map();
const UNLOCK_SETTLE_MS = 5000;

/**
 * Asks FocusTrack for a LeetCode problem that opens `domain` and takes the tab
 * there. Returns why not, or null when the problem is open. The last attempt
 * is kept for the pop-up's check list.
 */
function unlockSite(tab, domain) {
  if (!unlocking.has(tab.id)) {
    const run = (async () => {
      let why = null;
      try {
        const c = await post("/unlock", { domain });
        if (typeof c?.url !== "string" || !c.url.startsWith("https://leetcode.com/problems/")) why = "FocusTrack sent no problem";
        else await openProblem(tab, domain, c.url);
      } catch (e) {
        why = String(e?.message ?? e);
      }
      await chrome.storage.session.set({ unlockStep: { domain, why, at: Date.now() } }).catch(() => {});
      return why;
    })();
    unlocking.set(tab.id, run);
    run.then((why) => setTimeout(() => unlocking.delete(tab.id), why ? 0 : UNLOCK_SETTLE_MS));
  }
  return unlocking.get(tab.id);
}

async function activeState() {
  const win = await chrome.windows.getLastFocused().catch(() => null);
  if (!win) return { focused: false, domain: null, tab: null };
  const [tab] = await chrome.tabs.query({ active: true, windowId: win.id });
  const domain = tab && !tab.incognito ? domainOf(tab.url ?? "") : null;
  return { focused: !!win.focused, domain, tab };
}

/** Never let a tab we can't redirect (closing, dragged, privileged page) break the heartbeat. */
async function safeEnforce(tab, state) {
  try {
    await enforce(tab, state);
  } catch (e) {
    console.warn("FocusTrack: could not redirect a blocked tab", e);
  }
}

/** Pairing (#16): the token this browser got from FocusTrack, if it paired. */
async function token() {
  try {
    return (await chrome.storage.local.get("pairToken")).pairToken ?? null;
  } catch {
    return null;
  }
}

/** "!" on the toolbar icon while this browser isn't paired. */
function badge(text) {
  try {
    chrome.action?.setBadgeText({ text });
    if (text) chrome.action?.setBadgeBackgroundColor({ color: "#e11d48" });
  } catch {
    /* no badge API */
  }
}

/** A small request to the app; throws when it says no. */
async function post(path, body) {
  const t = await token();
  const res = await fetch(`${BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-FocusTrack": "1", ...(t ? { "X-FocusTrack-Token": t } : {}) },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) {
    // The app says why in plain words; keep that for the user.
    const why = await res.json().then((j) => j?.error, () => null);
    throw new Error(typeof why === "string" && why ? why : `HTTP ${res.status}`);
  }
  return res.json();
}

// Reading LeetCode results (#108): only with the user's permission for that site.
const LEETCODE = { origins: ["https://leetcode.com/*"], permissions: ["scripting"] };

async function checker() {
  try {
    if (!(await chrome.permissions.contains(LEETCODE))) return false;
    const have = await chrome.scripting.getRegisteredContentScripts({ ids: ["leetcode"] });
    if (!have.length) {
      await chrome.scripting.registerContentScripts([
        { id: "leetcode", js: ["leetcode.js"], matches: ["https://leetcode.com/*"], runAt: "document_idle" },
      ]);
      // Pages that were open already.
      for (const tab of await chrome.tabs.query({ url: "https://leetcode.com/*" })) {
        await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["leetcode.js"] }).catch(() => {});
      }
    }
    return true;
  } catch (e) {
    console.warn("FocusTrack: can't check LeetCode results", e);
    return false;
  }
}

// Allowed (or taken back) anywhere: start, and tell FocusTrack, right away.
chrome.permissions.onAdded?.addListener(() => checker().then(() => beat()));
chrome.permissions.onRemoved?.addListener(() => beat());

/** One request to the app, with a timeout. Throws a short, user-readable reason on failure. */
async function send(s) {
  let res;
  const t = await token();
  try {
    res = await fetch(API, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-FocusTrack": "1", ...(t ? { "X-FocusTrack-Token": t } : {}) },
      body: JSON.stringify({ browser: BROWSER, domain: s.domain, focused: s.focused, checker: await checker() }),
      signal: AbortSignal.timeout(5000),
    });
  } catch (e) {
    throw new Error(e?.name === "TimeoutError" ? "timed out" : `can't reach ${new URL(BASE).host}`);
  }
  if (res.status === 401) {
    badge("!");
    throw new Error("not paired");
  }
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  badge("");
  return res.json();
}

let current = null; // the heartbeat in progress, shared by everyone who asks
let again = false;

/** Sends a heartbeat. Concurrent callers share one request and all wait for its result. */
function beat() {
  if (current) {
    again = true;
    return current;
  }
  current = (async () => {
    const s = await activeState().catch(() => ({ focused: false, domain: null, tab: null }));
    let data;
    try {
      data = await send(s);
    } catch (e) {
      // Only a failed request means the app isn't reachable.
      await chrome.storage.session.set({ connected: false, lastError: e.message, current: s.domain });
      return false;
    }
    const state = {
      blocked: Array.isArray(data.blocked) ? data.blocked : [],
      focusBlocked: Array.isArray(data.focusBlocked) ? data.focusBlocked : [],
      focusAllowOnly: Array.isArray(data.focusAllowOnly) ? data.focusAllowOnly : null,
      focusEndsAt: data.focusEndsAt ?? null,
      pause: data.pause && Array.isArray(data.pause.sites) ? data.pause : null,
    };
    const before = await blockState();
    const wasFocus = before.focusBlocked.length > 0 || before.focusAllowOnly !== null;
    await chrome.storage.session.set({
      connected: true,
      lastError: null,
      tracking: !!data.tracking,
      ...state,
      current: s.domain,
      lastOk: Date.now(),
    });
    await safeEnforce(s.tab, state);
    // A focus round just started: close the door on distracting tabs that are already open.
    if (!wasFocus && (state.focusBlocked.length || state.focusAllowOnly)) {
      for (const tab of await chrome.tabs.query({}).catch(() => [])) await safeEnforce(tab, state);
    }
    return true;
  })().finally(() => {
    current = null;
    if (again) {
      again = false;
      beat();
    }
  });
  return current;
}

chrome.tabs.onActivated.addListener(() => beat());
chrome.windows.onFocusChanged.addListener(() => beat());
chrome.tabs.onUpdated.addListener(async (_id, info, tab) => {
  if (!info.url && info.status !== "complete") return;
  await safeEnforce(tab, await blockState());
  if (tab.active) beat();
});

chrome.alarms.create("focustrack-heartbeat", { periodInMinutes: 0.5 });
chrome.alarms.onAlarm.addListener((a) => {
  if (a.name === "focustrack-heartbeat") beat();
});
chrome.runtime.onStartup.addListener(() => beat());
chrome.runtime.onInstalled.addListener(() => beat());

// The popup and side panel ask for a fresh heartbeat and get its outcome.
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg?.type === "leetcode-step") {
    if (sender.id === chrome.runtime.id) {
      chrome.storage.session.set({ leetcodeStep: { step: String(msg.step), detail: String(msg.detail ?? ""), at: Date.now() } });
    }
    return false;
  }
  if (msg?.type === "leetcode-result") {
    // The problem is the one in the tab's own address.
    const url = sender.tab?.url ?? "";
    const slug = url.match(/^https:\/\/leetcode\.com\/problems\/([a-z0-9-]+)\//)?.[1];
    if (sender.id !== chrome.runtime.id || !slug) return false;
    post("/challenge", { slug, result: String(msg.result ?? "") }).then(
      (r) => {
        if (r.opened) beat(); // the site opens right away
        reply(r);
      },
      (e) => reply({ error: e?.notPaired ? "this browser isn't paired" : String(e?.message ?? e) }),
    );
    return true;
  }
  if (msg?.type === "refresh") {
    beat().then(reply, () => reply(false));
    return true;
  }
  return false;
});

beat();
