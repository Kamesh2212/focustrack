import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// #129: the shell's <main> is the only scroll container. It must be positioned, so absolutely
// positioned descendants (Tailwind `sr-only` labels, small markers) use it as their containing block.
// Without it they are laid out against the page and make the whole window scroll as well.
describe("app shell", () => {
  it("makes <main> both the scroll container and the containing block", () => {
    const src = readFileSync(resolve(__dirname, "../src/App.tsx"), "utf8");
    const main = src.match(/<main className="([^"]*)"/);
    expect(main).not.toBeNull();
    const classes = main![1].split(/\s+/);
    expect(classes).toContain("relative");
    expect(classes).toContain("overflow-y-auto");
  });
});
