import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { LimitEditor } from "../src/components/limits/LimitEditor";
import { draftError, emptyDraft, forOf, limitPayload, type Draft } from "../src/components/limits/limit";

const noop = () => {};
const render = (initial: Draft) => renderToStaticMarkup(<LimitEditor initial={initial} existing={[]} onDone={noop} onCancel={noop} />);
/** The <button> whose text is `label`, as markup. */
const button = (html: string, label: string) => html.match(new RegExp(`<button[^>]*>${label}</button>`))?.[0] ?? "";

describe("LimitEditor", () => {
  it("renders the For chips, Website first", () => {
    const html = render(emptyDraft());
    expect(html).toContain('aria-label="For"');
    expect(button(html, "Website")).toContain('aria-pressed="true"');
    expect(button(html, "App")).toContain('aria-pressed="false"');
    expect(button(html, "Group")).toContain('aria-pressed="false"');
    expect(html).not.toContain("Group name");
    expect(html).toContain("Add limit");
  });

  it("opens a draft with members in Group mode, chips disabled while editing", () => {
    const html = render({ ...emptyDraft(), targetId: 4, label: "Social", members: [{ kind: "website", key: "tiktok.com" }] });
    expect(button(html, "Group")).toContain('aria-pressed="true"');
    expect(button(html, "Group")).toContain("disabled");
    expect(button(html, "Website")).toContain("disabled");
    expect(html).toContain('aria-label="Group name"');
    expect(html).toContain("tiktok.com");
    expect(html).toContain("Save changes");
  });

  it("shows the 7 day boxes per day only", () => {
    const days = (html: string) => (html.match(/limit in minutes"/g) ?? []).length;
    expect(days(render(emptyDraft()))).toBe(7);
    expect(days(render({ ...emptyDraft(), period: "week" }))).toBe(0);
  });

  it("checks the selected action's radio", () => {
    const html = render({ ...emptyDraft(), action: "block" });
    const radios = html.match(/<input type="radio"[^>]*>/g) ?? [];
    expect(radios).toHaveLength(3);
    expect(radios.filter((r) => r.includes("checked"))).toHaveLength(1);
    expect(radios[2]).toContain("checked");
    expect(html).toContain("Notify me");
    expect(html).toContain("Warn, then block");
  });

  it("explains the app picker", () => {
    expect(render(emptyDraft("app"))).toContain("Apps list what you&#x27;ve used on this PC first, then everything installed.");
  });
});

describe("limit drafts", () => {
  it("is a group with a name or members", () => {
    expect(forOf(emptyDraft("app"))).toBe("app");
    expect(forOf({ ...emptyDraft(), label: "Social" })).toBe("group");
    expect(forOf({ ...emptyDraft(), members: [{ kind: "app", key: "x.exe" }] })).toBe("group");
  });

  it("needs a group name in Group mode", () => {
    expect(draftError(emptyDraft(), true, "id:1")).toBe("Give the group a name.");
    expect(draftError({ ...emptyDraft(), label: "  " }, true, "id:1")).toBe("Give the group a name.");
    expect(draftError({ ...emptyDraft(), label: "Social" }, true, "id:1")).toBeNull();
    expect(draftError(emptyDraft(), false, "id:1")).toBeNull();
    expect(draftError(emptyDraft(), false, "")).toBe("Choose a website.");
  });

  it("sends the chosen action, and no group outside Group mode", () => {
    const d: Draft = { ...emptyDraft(), action: "block", label: "Social", members: [{ kind: "website", key: "tiktok.com" }] };
    expect(limitPayload(d, false, 3)).toMatchObject({ action: "block", targetId: 3, label: null, members: [], dailyLimitSecs: 3600 });
    expect(limitPayload(d, true, 3)).toMatchObject({ action: "block", label: "Social", members: d.members });
  });
});
