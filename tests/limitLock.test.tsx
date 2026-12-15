import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { PhraseConfirm } from "../src/components/PhraseConfirm";
import { api } from "../src/lib/api";
import { attempt, STOP_PHRASE, typedPhrase } from "../src/lib/phrase";
import type { LimitStatus } from "../src/lib/types";

// No DOM in these tests: `api` only needs a `window` to know it is not in Tauri.
vi.hoisted(() => vi.stubGlobal("window", { location: { search: "" }, setTimeout }));

// The sample limits: none is used up until one is made so.
const usedUp = async (): Promise<LimitStatus> => {
  const [l] = await api.limits();
  await api.setLimit({ ...l, enabled: true, action: "block", dailyLimitSecs: 60, daySecs: [] }, STOP_PHRASE);
  return (await api.limits())[0];
};

/** Refused without the phrase (so the prompt opens), done with it. */
async function asksThenDoes(action: (phrase?: string) => Promise<unknown>) {
  const first = await attempt(action);
  expect(first.state).toBe("ask");
  expect(first).toHaveProperty("message", expect.stringContaining(STOP_PHRASE));
  expect((await attempt(action, STOP_PHRASE)).state).toBe("done");
}

describe("limit lock", () => {
  it("asks before a used-up limit is loosened, not before it is tightened", async () => {
    const l = await usedUp();
    expect((await attempt((p) => api.setLimit({ ...l, warnPct: 50 }, p))).state).toBe("done");
    await asksThenDoes((p) => api.setLimit({ ...l, dailyLimitSecs: 120 }, p));
  });

  it("asks before a used-up limit is switched off", async () => {
    const l = await usedUp();
    await asksThenDoes((p) => api.setLimit({ ...l, enabled: false }, p));
    expect((await api.limits())[0].enabled).toBe(false);
  });

  it("asks before more extensions, website blocking off or deleting all data", async () => {
    const l = await usedUp();
    const { overridesPerDay } = await api.settings();
    await asksThenDoes((p) => api.setOverridesPerDay(overridesPerDay + 1, p));
    expect((await attempt((p) => api.setOverridesPerDay(0, p))).state).toBe("done");
    await asksThenDoes((p) => api.checkLimitLock(p));
    await asksThenDoes((p) => api.deleteAllData(p));
    await api.deleteLimit(l.id, STOP_PHRASE);
  });

  it("asks before a used-up limit is deleted", async () => {
    const l = await usedUp();
    await asksThenDoes((p) => api.deleteLimit(l.id, p));
    expect((await attempt((p) => api.checkLimitLock(p))).state).toBe("done");
  });

  it("stays locked after +15, which itself asks nothing", async () => {
    const l = await usedUp();
    await api.setOverridesPerDay(5, STOP_PHRASE);
    expect((await attempt(() => api.overrideLimit(l.id))).state).toBe("done");
    await asksThenDoes((p) => api.deleteLimit(l.id, p));
  });

  it("shows the refusal with a phrase field, confirm off until it's typed", () => {
    const html = renderToStaticMarkup(
      <PhraseConfirm onConfirm={() => {}} onKeep={() => {}}>
        youtube.com is used up for now.
      </PhraseConfirm>,
    );
    expect(html).toContain("youtube.com is used up");
    expect(html).toContain('aria-label="Confirmation phrase"');
    expect(html.match(/<button[^>]*>Confirm<\/button>/)?.[0]).toContain("disabled");
    expect(typedPhrase("  i WANT to stop ")).toBe(true);
    expect(typedPhrase("i want to")).toBe(false);
  });

  it("reports other errors instead of asking", async () => {
    const fail = () => Promise.reject(new Error("Choose between 0 and 5"));
    expect(await attempt(fail)).toEqual({ state: "failed", message: "Choose between 0 and 5" });
  });
});
