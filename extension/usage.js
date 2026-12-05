// Shared by the popup and the side panel: talk to the FocusTrack app and
// render widgets. No inline scripts (MV3 CSP).

const BASE = globalThis.FOCUSTRACK_API; // from config.js, loaded by each page
const HEADERS = { "X-FocusTrack": "1" };

const HOST = { origins: [`${new URL(BASE).origin}/*`] };

// Pairing (#16): FocusTrack only answers browsers that paired with a code from
// its Settings. The token stays in this extension's own storage.
const TOKEN_KEY = "pairToken";

export async function getToken() {
  try {
    return (await chrome.storage.local.get(TOKEN_KEY))[TOKEN_KEY] ?? null;
  } catch {
    return null;
  }
}

async function authHeaders() {
  const token = await getToken();
  return token ? { ...HEADERS, "X-FocusTrack-Token": token } : HEADERS;
}

/** The app answered "not paired" (or forgot this browser). */
export class NotPaired extends Error {
  constructor() {
    super("not paired");
    this.notPaired = true;
  }
}

/** fetch with a timeout and short, user-readable errors. */
async function call(path, init = {}) {
  let res;
  try {
    res = await fetch(`${BASE}${path}`, { ...init, signal: AbortSignal.timeout(5000) });
  } catch (e) {
    throw new Error(e?.name === "TimeoutError" ? "timed out" : `can't reach ${new URL(BASE).host}`);
  }
  if (res.status === 401) throw new NotPaired();
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export const fetchSummary = async () => call("/summary", { headers: await authHeaders() });

const post = async (path, body) =>
  call(path, { method: "POST", headers: { ...(await authHeaders()), "Content-Type": "application/json" }, body: JSON.stringify(body) });

/** Access for reading LeetCode results (#108). */
export const LEETCODE = { origins: ["https://leetcode.com/*"], permissions: ["scripting"] };

/** Which steps of the result check work, in order. */
export async function checkSteps() {
  const allowed = await chrome.permissions.contains(LEETCODE).catch(() => false);
  const { connected, lastError, leetcodeStep: s, unlockStep: u } = await chrome.storage.session.get(["connected", "lastError", "leetcodeStep", "unlockStep"]);
  const last = {
    page: "LeetCode page seen. Press Submit there to test it.",
    submit: "Submit seen. Waiting for LeetCode's result…",
    result: `Result read: ${s?.detail}.`,
    none: `Submit seen, but ${s?.detail}. Please report this.`,
  }[s?.step];
  const paired = !!(await getToken());
  return [
    { ok: allowed, text: allowed ? "Allowed on leetcode.com." : "Not allowed on leetcode.com yet." },
    {
      ok: connected === true && paired,
      text: !paired ? "This browser isn't paired with FocusTrack." : connected === true ? "Connected to FocusTrack." : `Not connected to FocusTrack${lastError ? `: ${lastError}` : ""}.`,
    },
    { ok: !!s, text: last ?? "No LeetCode page seen yet: open or reload a problem." },
    ...(u ? [{ ok: !u.why, text: u.why ? `Opening ${u.domain}: no problem started (${u.why}).` : `Opening ${u.domain}: its problem opened.` }] : []),
  ];
}

/** Adds a LeetCode problem to FocusTrack's list (#107). */
export async function addProblem(slug, title, difficulty) {
  const res = await fetch(`${BASE}/problem`, {
    method: "POST",
    headers: { ...(await authHeaders()), "Content-Type": "application/json" },
    body: JSON.stringify({ slug, title, difficulty }),
    signal: AbortSignal.timeout(5000),
  }).catch(() => {
    throw new Error("Can't reach FocusTrack. Make sure it's running.");
  });
  if (res.status === 401) throw new NotPaired();
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
  return body;
}

export function browserFamily() {
  const ua = navigator.userAgent;
  if (/Firefox\//.test(ua)) return "firefox";
  const brands = (navigator.userAgentData?.brands ?? []).map((b) => b.brand);
  if (brands.some((b) => /Edge/.test(b)) || /Edg\//.test(ua)) return "edge";
  if (brands.includes("Brave") || navigator.brave) return "brave";
  if (brands.some((b) => /Opera/.test(b)) || /OPR\//.test(ua)) return "opera";
  if (brands.some((b) => /Vivaldi/.test(b))) return "vivaldi";
  return "chrome";
}

/** Pairs this browser with the code FocusTrack shows. Throws a readable reason. */
export async function pair(code) {
  let res;
  try {
    res = await fetch(`${BASE}/pair`, {
      method: "POST",
      headers: { ...HEADERS, "Content-Type": "application/json" },
      body: JSON.stringify({ code: code.trim(), browser: browserFamily() }),
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    throw new Error("Can't reach FocusTrack. Make sure it's running.");
  }
  if (res.status === 403) throw new Error("That code isn't right. Check it in FocusTrack and try again.");
  if (res.status === 409) throw new Error("The code has expired or none is open. In FocusTrack, choose Pair a browser again.");
  if (res.status === 429) throw new Error("Too many tries. In FocusTrack, choose Pair a browser again.");
  if (!res.ok) throw new Error(`FocusTrack couldn't pair (HTTP ${res.status}).`);
  const { token } = await res.json();
  await chrome.storage.local.set({ [TOKEN_KEY]: token });
  await chrome.runtime.sendMessage({ type: "refresh" }).catch(() => {});
}

/** The "pair this browser" form, shown until the browser is paired. */
export function renderPairing(root, onPaired) {
  const input = el("input", {
    type: "text",
    inputmode: "numeric",
    maxlength: "6",
    placeholder: "123456",
    "aria-label": "Pairing code",
    class: "code-input",
  });
  const error = el("p", { class: "small error", role: "alert" });
  const btn = el("button", { type: "button", class: "btn wide" }, "Pair");
  const go = async () => {
    error.textContent = "";
    btn.disabled = true;
    try {
      await pair(input.value);
      onPaired();
    } catch (e) {
      error.textContent = e.message;
      btn.disabled = false;
    }
  };
  btn.addEventListener("click", go);
  input.addEventListener("keydown", (ev) => ev.key === "Enter" && go());
  root.replaceChildren(
    el("p", {}, "Pair this browser with FocusTrack, once:"),
    el(
      "ol",
      { class: "small steps" },
      el("li", {}, "In FocusTrack, open Profile → Settings → Website tracking → Pair a browser."),
      el("li", {}, "Type the 6-digit code here."),
    ),
    input,
    btn,
    error,
  );
  input.focus();
}

/** Whether the browser lets the extension talk to the app (Firefox can withhold this). */
export async function hasHostAccess() {
  try {
    return await chrome.permissions.contains(HOST);
  } catch {
    return true;
  }
}

/** Must be called from a click. */
export const requestHostAccess = () => chrome.permissions.request(HOST);

export const toggleGoal = (id) => post("/goals/toggle", { id });
export const saveQuickNote = (text) => post("/notes", { text });

export function fmt(secs) {
  const s = Math.max(0, Math.round(secs));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) return m > 0 ? `${h}h ${m}m` : `${h}h`;
  if (m > 0) return `${m}m`;
  return `${s}s`;
}

export function fmtClock(secs) {
  const s = Math.max(0, Math.round(secs));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${r}` : `${m}:${r}`;
}

export function el(tag, attrs = {}, ...children) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "style") Object.assign(n.style, v);
    else if (k === "class") n.className = v;
    else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v);
  }
  for (const c of children) if (c != null) n.append(c);
  return n;
}

function bar(pct, cls, color) {
  return el("div", { class: "bar" }, el("div", { class: cls ?? "", style: { width: `${Math.max(3, pct)}%`, ...(color ? { background: color } : {}) } }));
}

function rows(items, empty, make) {
  if (!items.length) return [el("p", { class: "muted" }, empty)];
  return items.map(make);
}

// ------------------------------------------------------------------ widgets

export function screenTime(s) {
  return [
    el(
      "div",
      { class: "stats" },
      el("div", {}, el("span", { class: "label" }, "Screen time"), el("span", { class: "big" }, fmt(s.screenSecs))),
      el("div", {}, el("span", { class: "label" }, "On the web"), el("span", { class: "big" }, fmt(s.webSecs))),
      el("div", {}, el("span", { class: "label" }, "Active"), el("span", { class: "mid" }, fmt(s.activeSecs))),
      el("div", {}, el("span", { class: "label" }, "Focused"), el("span", { class: "mid" }, fmt(s.focusTodaySecs))),
    ),
  ];
}

export function websites(s, limit = 6) {
  const shown = s.topSites.slice(0, limit);
  const max = shown[0]?.secs || 1;
  return rows(shown, "No websites tracked yet today.", (x) =>
    el("div", { class: "row" }, el("span", { class: "name" }, x.domain), el("span", { class: "time" }, fmt(x.secs)), bar((x.secs / max) * 100, null, x.color)),
  );
}

export function apps(s, limit = 6) {
  const shown = s.topApps.slice(0, limit);
  const max = shown[0]?.secs || 1;
  return rows(shown, "No app usage yet today.", (x) =>
    el("div", { class: "row" }, el("span", { class: "name" }, x.name), el("span", { class: "time" }, fmt(x.secs)), bar((x.secs / max) * 100, null, x.color)),
  );
}

export function limits(s) {
  return rows(s.limits, "No limits set. Add them in the FocusTrack app.", (l) => {
    const allowed = l.dailyLimitSecs + (l.extraSecs ?? 0);
    const pct = Math.min(100, (l.usedSecs / allowed) * 100);
    const over = l.usedSecs >= allowed;
    const state = over ? "over" : pct >= l.warnPct ? "warn" : "ok";
    const text = over ? (l.action === "notify" ? "reached" : "blocked") : `${fmt(allowed - l.usedSecs)} left`;
    return el("div", { class: "row" }, el("span", { class: "name" }, l.name), el("span", { class: `time ${state}` }, text), bar(pct, `fill-${state}`));
  });
}

/** Goals, with checkboxes for custom (to-do style) goals. */
export function goals(s, onChange) {
  return rows(s.goals, "No goals yet. Add them on the FocusTrack dashboard.", (g) => {
    if (g.kind === "custom") {
      const box = el("input", { type: "checkbox", "aria-label": g.label });
      box.checked = g.state === "achieved";
      box.addEventListener("change", async () => {
        box.disabled = true;
        try {
          await toggleGoal(g.id);
        } finally {
          onChange?.();
        }
      });
      return el("label", { class: `todo ${box.checked ? "done" : ""}` }, box, el("span", {}, g.label));
    }
    const timeGoal = g.kind !== "min_focus_sessions";
    const pct = Math.min(100, (g.current / Math.max(1, g.target)) * 100);
    const state = g.state === "exceeded" ? "over" : g.state === "achieved" ? "done" : "ok";
    const progress = timeGoal ? `${fmt(g.current)} / ${fmt(g.target)}` : `${g.current} / ${g.target}`;
    return el(
      "div",
      { class: "row" },
      el("span", { class: "name" }, g.label),
      el("span", { class: `time ${state}` }, g.state === "achieved" ? "done ✓" : progress),
      bar(pct, `fill-${state}`),
    );
  });
}

let focusTimer = null;
export function focus(s) {
  clearInterval(focusTimer);
  const f = s.focus;
  if (!f) return [el("p", { class: "muted" }, "No session running. Start one from FocusTrack → Productivity.")];
  const end = new Date(f.endsAt.replace(" ", "T")).getTime();
  const time = el("span", { class: "big" });
  const tick = () => (time.textContent = fmtClock((end - Date.now()) / 1000));
  tick();
  focusTimer = setInterval(tick, 1000);
  const what = f.phase === "focus" ? (f.mode === "study" ? "Studying" : "Focusing") : "Break";
  return [
    el(
      "div",
      { class: "focus-banner" },
      el("div", {}, `${what}: ${f.subject || f.label}`),
      time,
      el("div", { class: "small" }, [f.rounds > 1 ? `Round ${f.round} of ${f.rounds}` : null, f.profileName ? `${f.profileName} on` : null].filter(Boolean).join(" · ")),
      f.goalText ? el("div", { class: "small" }, `Goal: ${f.goalText}`) : null,
    ),
  ];
}

export function productivity(s) {
  const total = s.productiveSecs + s.neutralSecs + s.distractingSecs;
  if (!total) return [el("p", { class: "muted" }, "Nothing tracked yet today.")];
  const pct = (x) => (x / total) * 100;
  return [
    el(
      "div",
      { class: "split" },
      el("div", { class: "fill-done", style: { width: `${pct(s.productiveSecs)}%` } }),
      el("div", { class: "neutral", style: { width: `${pct(s.neutralSecs)}%` } }),
      el("div", { class: "fill-over", style: { width: `${pct(s.distractingSecs)}%` } }),
    ),
    el(
      "div",
      { class: "legend" },
      el("span", {}, `Productive ${fmt(s.productiveSecs)}`),
      el("span", {}, `Neutral ${fmt(s.neutralSecs)}`),
      el("span", {}, `Distracting ${fmt(s.distractingSecs)}`),
    ),
  ];
}

export function quickNote() {
  const area = el("textarea", { rows: "3", placeholder: "Jot something down… (saved to Quick notes in FocusTrack)", "aria-label": "Quick note" });
  const status = el("span", { class: "small muted" });
  const save = el("button", { type: "button", class: "btn" }, "Save note");
  save.addEventListener("click", async () => {
    const text = area.value.trim();
    if (!text) return;
    save.disabled = true;
    try {
      await saveQuickNote(text);
      area.value = "";
      status.textContent = "Saved ✓";
    } catch {
      status.textContent = "Couldn't save — is FocusTrack running?";
    } finally {
      save.disabled = false;
      setTimeout(() => (status.textContent = ""), 3000);
    }
  });
  return [area, el("div", { class: "actions" }, save, status)];
}

export const WIDGETS = [
  { id: "screen", title: "Today's screen time", render: screenTime },
  { id: "goals", title: "Today's goals & to-dos", render: goals },
  { id: "focus", title: "Focus session", render: focus },
  { id: "websites", title: "Website usage", render: websites },
  { id: "apps", title: "App usage", render: apps },
  { id: "productivity", title: "Productivity summary", render: productivity },
  { id: "limits", title: "Usage limits", render: limits },
  { id: "note", title: "Quick note", render: quickNote, static: true },
];

export const DEFAULT_LAYOUT = [
  { id: "screen", on: true },
  { id: "goals", on: true },
  { id: "focus", on: true },
  { id: "note", on: true },
  { id: "websites", on: false },
  { id: "apps", on: false },
  { id: "productivity", on: false },
  { id: "limits", on: false },
];

export async function loadLayout() {
  const { layout } = await chrome.storage.sync.get("layout");
  if (!Array.isArray(layout)) return DEFAULT_LAYOUT.map((x) => ({ ...x }));
  const known = new Set(WIDGETS.map((w) => w.id));
  const out = layout.filter((x) => known.has(x.id));
  for (const d of DEFAULT_LAYOUT) if (!out.some((x) => x.id === d.id)) out.push({ ...d, on: false });
  return out;
}

export const saveLayout = (layout) => chrome.storage.sync.set({ layout });
