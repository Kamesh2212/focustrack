import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { PageContext } from "../src/lib/nav";
import { Dialog } from "../src/components/ui";

const render = (phone: boolean) =>
  renderToStaticMarkup(
    <PageContext.Provider value={{ page: "dashboard", phone }}>
      <Dialog title="Edit goal" onClose={() => {}}>
        <input />
      </Dialog>
    </PageContext.Provider>,
  );

describe("Dialog", () => {
  it("is a bottom sheet that scrolls inside on phones", () => {
    const html = render(true);
    expect(html).toContain("items-end");
    expect(html).toContain("rounded-t-[28px]");
    expect(html).toContain("max-h-full");
    expect(html).toContain("overflow-y-auto");
    expect(html).toContain("var(--ft-inset-bottom");
  });

  it("stays a centred window on desktop", () => {
    const html = render(false);
    expect(html).toContain("items-start overflow-y-auto px-4 py-14");
    expect(html).toContain("rounded-3xl border border-line-strong p-8");
    expect(html).not.toContain("rounded-t-");
  });

  it("is labelled and has a close button either way", () => {
    for (const phone of [true, false]) {
      expect(render(phone)).toContain('aria-modal="true"');
      expect(render(phone)).toContain('aria-label="Close"');
    }
  });
});
