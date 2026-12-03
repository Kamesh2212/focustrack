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
  const result = () => {
    const el = document.querySelector('[data-e2e-locator="submission-result"], [data-e2e-locator="console-result"]');
    return el?.textContent?.trim().slice(0, 40) || null;
  };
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
    const until = Date.now() + 120_000;
    while (mine === watch && Date.now() < until) {
      await new Promise((r) => setTimeout(r, 500));
      const id = submissionId();
      const text = id && id !== before ? result() : null;
      if (!text || /pending|judging|running/i.test(text)) continue;
      const res = await chrome.runtime.sendMessage({ type: "leetcode-result", result: text }).catch(() => null);
      if (res?.opened) toast(`FocusTrack: ${res.opened} is open for ${res.minutes} minutes`);
      else if (res?.accepted) toast("FocusTrack: challenge accepted");
      return;
    }
  }

  // Only real key presses and clicks by the user.
  document.addEventListener(
    "click",
    (e) => {
      if (e.isTrusted && e.target instanceof Element && e.target.closest('[data-e2e-locator="console-submit-button"]')) submitted();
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
