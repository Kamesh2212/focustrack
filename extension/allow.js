// Asks for access to leetcode.com in a tab of its own (Firefox closes the popup
// while it asks), and shows which steps of the result check work (#108).
import { LEETCODE, checkSteps, el } from "./usage.js";

const $ = (id) => document.getElementById(id);

async function show() {
  const steps = await checkSteps();
  $("allow").hidden = steps[0].ok;
  $("steps").replaceChildren(...steps.map((s) => el("li", { class: s.ok ? "ok" : "todo" }, `${s.ok ? "✓" : "○"} ${s.text}`)));
}

// The request must come straight from the click.
$("allow").addEventListener("click", () => {
  chrome.permissions.request(LEETCODE).then(
    async () => {
      await chrome.runtime.sendMessage({ type: "refresh" }).catch(() => {});
      show();
    },
    (e) => $("steps").replaceChildren(el("li", { class: "todo" }, `The browser refused: ${e.message}`)),
  );
});
show();
setInterval(show, 2000);
