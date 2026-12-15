import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { Segmented } from "../src/components/controls";

const chips = (touch: boolean) =>
  renderToStaticMarkup(<Segmented label="Device" touch={touch} value="a" onChange={() => {}} options={[{ value: "a", label: "A very long device name" }]} />);

describe("Segmented", () => {
  it("cuts a long phone chip short instead of widening the page", () => {
    expect(chips(true)).toContain("max-w-full truncate");
    expect(chips(false)).not.toContain("truncate");
  });
});
