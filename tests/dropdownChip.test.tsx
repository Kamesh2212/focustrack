import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { backScreen } from "../src/lib/hooks";
import { ChipMenu, DropdownChip, isOutside } from "../src/components/DropdownChip";
import { FilterBar } from "../src/components/FilterBar";

const options = [
  { value: "today", label: "Today" },
  { value: "7d", label: "7 days" },
  { value: "custom", label: "Custom…" },
];

describe("DropdownChip", () => {
  it("is a closed 32px chip with a 44px tap area, showing the chosen option", () => {
    const html = renderToStaticMarkup(
      <DropdownChip label="Period" text="7 days" icon={<i />} options={options} value="7d" onChange={() => {}} />,
    );
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('aria-label="Period"');
    expect(html).toContain("h-11");
    expect(html).toContain("h-8");
    expect(html).toContain("truncate");
    expect(html).not.toContain('role="menu"');
  });

  it("lists every option, with a check on the chosen one", () => {
    const html = renderToStaticMarkup(<ChipMenu label="Period" options={options} value="7d" onPick={() => {}} />);
    expect(html).toContain('role="menu"');
    for (const o of options) expect(html).toContain(o.label);
    expect(html.match(/aria-checked="true"/g)).toHaveLength(1);
    expect(html.match(/aria-checked="false"/g)).toHaveLength(2);
    expect(html.match(/<svg/g)).toHaveLength(1);
  });

  it("lines the menu up with the chip's right edge for align end, so it stays inside the page", () => {
    const end = renderToStaticMarkup(<ChipMenu label="Devices" options={options} value="7d" onPick={() => {}} align="end" />);
    const start = renderToStaticMarkup(<ChipMenu label="Devices" options={options} value="7d" onPick={() => {}} />);
    expect(end).toContain("right-0");
    expect(end).not.toContain("left-0");
    expect(start).toContain("left-0");
  });

  it("calls onPick with the tapped option", () => {
    const onPick = vi.fn<(v: string) => void>();
    const menu = ChipMenu({ label: "Period", options, value: "7d", onPick });
    const buttons = (menu.props.children as { props: { onClick: () => void } }[]).filter(Boolean);
    buttons[2].props.onClick();
    expect(onPick).toHaveBeenCalledWith("custom");
  });

  it("closes on a tap outside, not inside", () => {
    const inside = {};
    const root = { contains: (n: unknown) => n === inside };
    expect(isOutside(root, {})).toBe(true);
    expect(isOutside(root, inside)).toBe(false);
    expect(isOutside(null, {})).toBe(false);
  });
});

describe("Android Back with a menu open", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("closes the menu through its history entry", () => {
    const win = new EventTarget() as EventTarget & { location: { hash: string }; history: unknown };
    const entries = ["#insights"];
    win.location = { get hash() { return entries[entries.length - 1]; } };
    win.history = {
      pushState: () => entries.push("#insights"),
      replaceState: () => {},
      back: () => {
        entries.pop();
        win.dispatchEvent(new Event("popstate"));
      },
    };
    vi.stubGlobal("window", win);
    const close = vi.fn<() => void>();
    const screen = backScreen(close);
    screen.listen();
    screen.show();
    expect(entries).toHaveLength(2);
    screen.back();
    expect(close).toHaveBeenCalledTimes(1);
    expect(entries).toHaveLength(1);
  });
});

describe("FilterBar", () => {
  it("is one row that never wraps", () => {
    const html = renderToStaticMarkup(<FilterBar below={<p>dates</p>}><b>a</b><b>b</b></FilterBar>);
    expect(html).toContain("flex min-w-0 items-center gap-2");
    expect(html).not.toContain("flex-wrap");
    expect(html.indexOf("<b>a")).toBeLessThan(html.indexOf("dates"));
  });
});
