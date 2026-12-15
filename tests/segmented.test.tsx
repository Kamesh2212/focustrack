import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { Segmented } from "../src/components/controls";
import { InsightsRange } from "../src/components/insights/InsightsRange";

const chips = (touch: boolean) =>
  renderToStaticMarkup(<Segmented label="Device" touch={touch} value="a" onChange={() => {}} options={[{ value: "a", label: "A very long device name" }]} />);

describe("Segmented", () => {
  it("keeps the range and device row within the page", () => {
    const html = renderToStaticMarkup(<InsightsRange range="today" onRange={() => {}} custom={{ from: "2026-12-01", to: "2026-12-02" }} onCustom={() => {}} devices={[]} device="all" onDevice={() => {}} />);
    expect(html).toContain("min-w-0 max-w-full flex-wrap");
  });

  it("cuts a long phone chip short instead of widening the page", () => {
    expect(chips(true)).toContain("max-w-full truncate");
    expect(chips(false)).not.toContain("truncate");
  });
});
