import { describe, expect, it } from "vitest";
import { WIDGETS, moveTo, parseLayout } from "../src/components/dashboard/layout";

describe("parseLayout", () => {
  it("shows every section when nothing is saved or the text is broken", () => {
    for (const raw of ["", "not json", "{}"]) {
      const l = parseLayout(raw);
      expect(l.map((x) => x.id)).toEqual(WIDGETS.map((w) => w.id));
      expect(l.every((x) => x.visible)).toBe(true);
    }
  });

  it("keeps the saved order, drops unknown sections and adds new ones at the end", () => {
    const l = parseLayout(JSON.stringify([{ id: "notes", visible: false }, { id: "gone", visible: true }, { id: "overview", visible: true }]));
    expect(l.slice(0, 2)).toEqual([
      { id: "notes", visible: false },
      { id: "overview", visible: true },
    ]);
    expect(l).toHaveLength(WIDGETS.length);
    expect(l.find((x) => x.id === "goals")?.visible).toBe(true);
  });
});

describe("moveTo", () => {
  const l = parseLayout("").slice(0, 3);

  it("moves an item to a position", () => {
    expect(moveTo(l, l[0].id, 2).map((x) => x.id)).toEqual([l[1].id, l[2].id, l[0].id]);
  });

  it("leaves the list alone for moves out of range", () => {
    expect(moveTo(l, l[0].id, 3)).toBe(l);
    expect(moveTo(l, "nope", 1)).toBe(l);
  });
});
