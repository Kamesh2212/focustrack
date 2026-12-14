import { describe, expect, it } from "vitest";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PageContext } from "../src/lib/nav";
import { Dialog } from "../src/components/ui";
import { LimitEditor } from "../src/components/limits/LimitEditor";
import { GroupEditor } from "../src/components/limits/GroupEditor";
import { emptyDraft, type Draft } from "../src/components/limits/limit";
import { ProfileEditor } from "../src/components/session/ProfileEditor";
import { newProfile } from "../src/components/session/profile";
import type { Profile } from "../src/lib/types";

const noop = () => {};
const render = (node: ReactNode, phone = true) =>
  renderToStaticMarkup(<PageContext.Provider value={{ page: "blocking", phone }}>{node}</PageContext.Provider>);
const limit = (d: Draft, phone = true) => render(<LimitEditor initial={d} existing={[]} onDone={noop} onCancel={noop} />, phone);
const profile = (p: Profile, phone = true) => render(<ProfileEditor initial={p} onDone={noop} onCancel={noop} />, phone);
const saved: Profile = { ...newProfile(), id: 7, name: "Study Mode", apps: ["steam.exe"], sites: ["twitch.tv"], endEarly: "strict" };

/** Every button, input and select in `html` that isn't at least 44px tall. A switch gets its 44px from its button. */
const small = (html: string) =>
  (html.match(/<(button|select|input)\b[^>]*>/g) ?? []).filter((tag) => !/\b(min-)?h-1[12]\b|min-h-\[52px\]/.test(tag));

const group: Draft = { ...emptyDraft("app"), targetId: 4, label: "Social", members: [{ kind: "website", key: "tiktok.com" }] };

describe("Limit editor on a phone", () => {
  it("has 44px controls for an app, a website, a group and a weekly budget", () => {
    for (const d of [emptyDraft("app"), emptyDraft(), group, { ...emptyDraft(), period: "week" as const }]) {
      expect(small(limit(d))).toEqual([]);
    }
  });

  it("picks the action with chips and explains the chosen one", () => {
    const html = limit({ ...emptyDraft("app"), action: "block" });
    expect(html).not.toContain('type="radio"');
    for (const part of ["Notify me", "Warn, then block", "Close the app as soon as the limit is reached", "Warn me at", "Cancel", "Add limit"]) {
      expect(html).toContain(part);
    }
  });

  it("lays the weekday boxes out in two rows", () => {
    expect(limit(emptyDraft())).toContain("grid-cols-4");
    expect(limit(emptyDraft())).not.toContain("grid-cols-7");
  });

  it("keeps desktop as it was", () => {
    const html = limit(emptyDraft("app"), false);
    for (const part of ["grid-cols-7", 'type="radio"', "this PC", "gap-[22px]"]) expect(html).toContain(part);
    for (const part of ["h-11", "bg-surface p-4", "this phone"]) expect(html).not.toContain(part);
  });

  it("wraps long group members and gives their remove button 44px", () => {
    const html = render(<GroupEditor members={[{ kind: "website", key: "a-very-long-website-name-that-goes-on.example.com" }]} options={[]} onChange={noop} />);
    expect(html).toContain("break-all");
    expect(small(html)).toEqual([]);
  });
});

describe("Profile editor on a phone", () => {
  it("has 44px controls, rows with a kind and an Add button", () => {
    const html = profile(saved);
    expect(small(html).filter((t) => !t.includes('role="switch"'))).toEqual([]);
    for (const part of [">App</p>", ">Site</p>", 'aria-label="Remove twitch.tv"', ">Add</button>", "Delete…", "Save profile", "Cancel"]) {
      expect(html).toContain(part);
    }
  });

  it("offers both modes and every way to end early, with the chosen one pressed", () => {
    const html = profile({ ...saved, mode: "allow_only" });
    expect(html).not.toContain('type="radio"');
    expect(html).toMatch(/aria-pressed="true"[^>]*>Allow only these</);
    expect(html).toMatch(/aria-pressed="true"[^>]*>Ask, wait a minute, then type it</);
    for (const part of [">Any time<", ">Type “I want to stop”<", "The strictest. Good for Deep Focus."]) expect(html).toContain(part);
  });

  it("keeps desktop as it was", () => {
    const html = profile(saved, false);
    for (const part of ['type="radio"', "@md:grid-cols-2", "h-[30px]", "gap-[22px]"]) expect(html).toContain(part);
    for (const part of ["h-11", "bg-surface p-4", ">Add</button>"]) expect(html).not.toContain(part);
  });
});

describe("full-height sheet", () => {
  const sheet = (phone: boolean) => render(<Dialog title="Edit limit" full onClose={noop}><input /></Dialog>, phone);

  it("fills the phone screen with a Back button", () => {
    const html = sheet(true);
    expect(html).toContain("h-full bg-canvas");
    expect(html).toContain('aria-label="Back"');
    expect(html).not.toContain('aria-label="Close"');
  });

  it("changes nothing on desktop", () => {
    expect(sheet(false)).toContain('aria-label="Close"');
    expect(sheet(false)).toContain("bg-surface");
  });
});
