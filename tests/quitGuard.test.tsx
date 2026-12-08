import { describe, expect, it, vi } from "vitest";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { QuitGuardInfo } from "../src/lib/types";

const api = {
  confirmQuit: vi.fn<(phrase: string | null) => Promise<void>>(() => Promise.resolve()),
  requestQuit: vi.fn<() => Promise<number>>(() => Promise.resolve(5)),
};
vi.mock("../src/lib/api", () => ({ api, isTauri: false }));

const { QuitView, hideToTray, quitState } = await import("../src/components/QuitGuard");
const { Button } = await import("../src/components/ui");

type Props = Parameters<typeof QuitView>[0];
const session: QuitGuardInfo = { kind: "session", label: "Deep work", rule: "confirm", waitSecs: null, phrase: "I choose to stop" };

function props(over: Partial<Props> = {}): Props {
  const noop = () => {};
  return {
    guard: session, revealed: false, wait: null, phrase: "", busy: false, error: null,
    onKeep: noop, onHide: noop, onReveal: noop, onAsk: noop, onPhrase: noop, onQuit: noop, ...over,
  };
}

function text(n: ReactNode): string {
  if (n == null || typeof n === "boolean") return "";
  if (typeof n === "string" || typeof n === "number") return String(n);
  if (Array.isArray(n)) return n.map(text).join("");
  if (isValidElement<{ children?: ReactNode }>(n)) return text(n.props.children);
  return "";
}

/** The Buttons in a rendered QuitView tree (QuitView uses no hooks, so it can be called directly). */
function buttons(n: ReactNode, out: ReactElement<{ onClick?: () => void; disabled?: boolean; children?: ReactNode }>[] = []) {
  if (Array.isArray(n)) n.forEach((c) => buttons(c, out));
  else if (isValidElement<{ children?: ReactNode }>(n)) {
    if (n.type === Button) out.push(n as never);
    buttons(n.props.children, out);
  }
  return out;
}
const byText = (p: Props, label: string) => buttons(QuitView(p)).find((b) => text(b.props.children) === label);

describe("quit dialog", () => {
  it("renders the title, the session line and three stacked buttons in tokens", () => {
    const html = renderToStaticMarkup(<QuitView {...props()} />);
    expect(html).toMatch(/role="dialog"[^>]*aria-modal="true"/);
    expect(html).toMatch(/<h2[^>]*font-display text-xl font-semibold[^>]*>Quit FocusTrack\?<\/h2>/);
    expect(html).toContain("Deep work</b> is blocking distractions. Quitting ends it early and shows up");
    expect(buttons(QuitView(props())).map((b) => text(b.props.children))).toEqual(["Keep focusing", "Hide to the tray", "Quit anyway…"]);
    expect(html).not.toMatch(/slate-|amber-|rose-|bg-white/);
  });

  it("words schedule and Focus first guards", () => {
    const sched = renderToStaticMarkup(<QuitView {...props({ guard: { ...session, kind: "schedule", label: "Evenings" } })} />);
    expect(sched).toContain("Your <b");
    expect(sched).toContain("schedule is blocking distractions. Quitting lifts it until");
    const first = renderToStaticMarkup(<QuitView {...props({ guard: { ...session, kind: "focus_first" } })} />);
    expect(first).toContain("Focus first</b> is blocking distractions until you&#x27;ve done your productive");
  });

  it("Keep focusing and Hide to the tray close the dialog", async () => {
    const onKeep = vi.fn<() => void>();
    const onHide = vi.fn<() => void>();
    byText(props({ onKeep, onHide }), "Keep focusing")!.props.onClick!();
    byText(props({ onKeep, onHide }), "Hide to the tray")!.props.onClick!();
    expect(onKeep).toHaveBeenCalledOnce();
    expect(onHide).toHaveBeenCalledOnce();
    const close = vi.fn<() => void>();
    await hideToTray(close); // browser preview: no window to hide, just closes
    expect(close).toHaveBeenCalledOnce();
  });

  it("allow: Quit anyway quits at once", () => {
    const onQuit = vi.fn<() => void>();
    const onReveal = vi.fn<() => void>();
    byText(props({ guard: { ...session, rule: "allow" }, onQuit, onReveal }), "Quit anyway")!.props.onClick!();
    expect(onQuit).toHaveBeenCalledOnce();
    expect(onReveal).not.toHaveBeenCalled();
    expect(quitState({ ...session, rule: "allow" }, null, "", false)).toMatchObject({ needsPhrase: false, canQuit: true });
  });

  it("confirm: Quit anyway… reveals the phrase, and the final button waits for it", () => {
    const onReveal = vi.fn<() => void>();
    byText(props({ onReveal }), "Quit anyway…")!.props.onClick!();
    expect(onReveal).toHaveBeenCalledOnce();
    const shown = props({ revealed: true, phrase: "i choose" });
    expect(renderToStaticMarkup(<QuitView {...shown} />)).toContain('aria-label="Confirmation phrase"');
    expect(byText(shown, "Quit FocusTrack")!.props.disabled).toBe(true);
    expect(byText({ ...shown, phrase: " I CHOOSE TO STOP " }, "Quit FocusTrack")!.props.disabled).toBe(false);
  });

  it("strict: asks first, counts down, then wants the phrase", () => {
    const guard: QuitGuardInfo = { ...session, rule: "strict" };
    const onAsk = vi.fn<() => void>();
    byText(props({ guard, revealed: true, onAsk }), "I want to quit")!.props.onClick!();
    expect(onAsk).toHaveBeenCalledOnce();
    expect(renderToStaticMarkup(<QuitView {...props({ guard, revealed: true, wait: 4 })} />)).toContain("You can quit in <b");
    expect(byText(props({ guard, revealed: true, wait: 4 }), "Quit FocusTrack")).toBeUndefined();
    expect(byText(props({ guard, revealed: true, wait: 0 }), "Quit FocusTrack")!.props.disabled).toBe(true);
  });
});
