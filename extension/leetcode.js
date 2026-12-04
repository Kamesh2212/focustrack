// Runs on leetcode.com problem pages only if the user allowed it (#108).
//
// After the user presses Submit, it waits for LeetCode's own result of that new
// submission and tells FocusTrack "Accepted" or the like. It reads nothing else:
// not the code, the problem text or the account. Opening an old submission
// doesn't count, because its ID was there before or no Submit came first.
(() => {
  if (globalThis.__focustrackChecker) return;
  globalThis.__focustrackChecker = true;

  const submissionId = () => location.pathname.match(/^\/problems\/[a-z0-9-]+\/submissions\/(\d+)/)?.[1] ?? null;
  const resultEl = () => document.querySelector('[data-e2e-locator="submission-result"], [data-e2e-locator="console-result"]');
  // Which steps happened, for the extension's status.
  const log = (step, detail) => chrome.runtime.sendMessage({ type: "leetcode-step", step, detail }).catch(() => {});
  log("page");
  let watch = 0;

  function toast(text) {
    const box = document.createElement("div");
    box.textContent = text;
    box.style.cssText =
      "position:fixed;right:20px;bottom:20px;z-index:2147483647;padding:12px 16px;border-radius:10px;background:#4f46e5;color:#fff;font:600 14px system-ui;box-shadow:0 6px 24px #0006";
    document.body.append(box);
    setTimeout(() => box.remove(), 8000);
  }

  async function submitted() {
    const mine = ++watch;
    const before = submissionId();
    log("submit");
    const until = Date.now() + 120_000;
    while (mine === watch && Date.now() < until) {
      await new Promise((r) => setTimeout(r, 500));
      // A new submission has its own address.
      const id = submissionId();
      const text = id && id !== before ? resultEl()?.textContent?.trim().slice(0, 40) : null;
      if (!text || /pending|judging|running/i.test(text)) continue;
      const res = await chrome.runtime.sendMessage({ type: "leetcode-result", result: text }).catch(() => null);
      if (res?.opened) toast(`FocusTrack: ${res.opened} is open for ${res.minutes} minutes`);
      else if (res?.accepted) toast("FocusTrack: challenge accepted");
      // A problem without a running challenge isn't recorded.
      const why = !res ? "FocusTrack didn't answer" : res.error ? res.error : "";
      const took = res?.accepted ? "recorded" : /^accepted$/i.test(text) ? "no running challenge for this problem" : "not accepted";
      log("result", `${text} (${why || took})`);
      return;
    }
    if (mine === watch) log("none", submissionId() === before ? "no new submission" : "no result found");
  }

  const isSubmit = (t) => {
    const b = t.closest('button, [role="button"], [data-e2e-locator="console-submit-button"]');
    return !!b && (b.matches('[data-e2e-locator="console-submit-button"]') || b.textContent.trim() === "Submit");
  };

  // Only real key presses and clicks by the user.
  document.addEventListener(
    "click",
    (e) => {
      if (e.isTrusted && e.target instanceof Element && isSubmit(e.target)) submitted();
    },
    true,
  );
  document.addEventListener(
    "keydown",
    (e) => {
      if (e.isTrusted && e.key === "Enter" && (e.ctrlKey || e.metaKey)) submitted();
    },
    true,
  );
})();
