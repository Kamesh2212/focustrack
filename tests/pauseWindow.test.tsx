import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { PauseRequest, UrgeSummary } from "../src/lib/types";

const api = { pauseAnswer: vi.fn<(open: boolean) => Promise<null>>(() => Promise.resolve(null)) };
vi.mock("../src/lib/api", () => ({ api }));

const { PauseView, sendPauseAnswer, urgeLine } = await import("../src/pages/Pause");

const req: PauseRequest = { key: "steam.exe", name: "Steam", secs: 10, allowMins: 15, today: 3 };
const urges: UrgeSummary = { blocked: 2, resisted: 7, opened: 3, top: [], days: [] };
const noop = () => {};

beforeEach(() => api.pauseAnswer.mockClear());

describe("pause window", () => {
  it("names the app, breathes in focus colours and asks the question", () => {
    const html = renderToStaticMarkup(<PauseView req={req} urges={null} left={10} busy={false} onAnswer={noop} />);
    expect(html).toContain("You&#x27;re opening Steam");
    expect(html).toMatch(/<h1[^>]*font-display[^>]*>Do you really want to\?<\/h1>/);
    expect(html).toContain("ft-breathe ");
    expect(html).toContain("ft-breathe-inner");
    expect(html).toContain("bg-focus-soft");
    expect(html).toContain("Not now");
  });

  it("waits before Open anyway is ready", () => {
    const waiting = renderToStaticMarkup(<PauseView req={req} urges={null} left={7} busy={false} onAnswer={noop} />);
    expect(waiting).toMatch(/<button[^>]*disabled=""[^>]*>Open anyway in 7 s<\/button>/);
    const ready = renderToStaticMarkup(<PauseView req={req} urges={null} left={0} busy={false} onAnswer={noop} />);
    expect(ready).toMatch(/<button[^>]*aria-label="Open Steam for 15 min"[^>]*>Open anyway<\/button>/);
    expect(ready).not.toMatch(/disabled=""[^>]*>Open anyway/);
  });

  it("shows this week's urges let go, else today's count", () => {
    expect(urgeLine(urges)).toBe("7 of 12 urges let go this week");
    expect(urgeLine({ ...urges, blocked: 0, resisted: 0, opened: 0 })).toBeNull();
    expect(renderToStaticMarkup(<PauseView req={req} urges={urges} left={0} busy={false} onAnswer={noop} />)).toContain("7 of 12 urges let go this week");
    expect(renderToStaticMarkup(<PauseView req={req} urges={null} left={0} busy={false} onAnswer={noop} />)).toContain("reached for a distraction 3 times today");
  });

  it("answers Not now and Open anyway", async () => {
    await sendPauseAnswer(false);
    await sendPauseAnswer(true);
    expect(api.pauseAnswer.mock.calls).toEqual([[false], [true]]);
  });

  it("truncates a long app name and keeps it in the title", () => {
    const name = "A very long application name that would never fit on one line";
    const html = renderToStaticMarkup(<PauseView req={{ ...req, name }} urges={null} left={0} busy={false} onAnswer={noop} />);
    expect(html).toContain(`title="${name}"`);
  });
});
