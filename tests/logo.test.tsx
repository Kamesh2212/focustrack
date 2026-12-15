import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { Logo, LogoMark } from "../src/components/Logo";

describe("Logo", () => {
  it("draws the rings and the dot in the brand colours", () => {
    const html = renderToStaticMarkup(<LogoMark />);
    expect(html).toContain("#4f51d6");
    expect(html).toContain("#f2b66d");
    expect(html.match(/<circle/g)).toHaveLength(3);
  });

  it("is decorative unless it is given a name", () => {
    expect(renderToStaticMarkup(<LogoMark />)).toContain('aria-hidden="true"');
    const named = renderToStaticMarkup(<LogoMark label="FocusTrack" />);
    expect(named).toContain('role="img"');
    expect(named).toContain('aria-label="FocusTrack"');
    expect(named).not.toContain("aria-hidden");
  });

  it("shows the name next to the mark when asked", () => {
    expect(renderToStaticMarkup(<Logo withName />)).toContain("FocusTrack</span>");
    expect(renderToStaticMarkup(<Logo />)).not.toContain("FocusTrack");
  });
});
