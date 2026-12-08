import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ProfileDialog, ProfileTile } from "../src/components/guardrails/ProfileTiles";
import { newProfile } from "../src/components/session/profile";
import { LimitsActions } from "../src/components/guardrails/LimitsCard";
import { LimitRow } from "../src/components/limits/LimitRow";
import type { LimitStatus, Profile } from "../src/lib/types";

const noop = () => {};
const study: Profile = { ...newProfile(), id: 3, name: "Study Mode", categories: ["Gaming"], sites: ["reddit.com"], endEarly: "strict" };

describe("profile tiles", () => {
  it("shows the name, mode, what it blocks and how to end early", () => {
    const html = renderToStaticMarkup(<ProfileTile p={study} onOpen={noop} />);
    expect(html).toContain("Study Mode");
    expect(html).toContain("Blocks");
    expect(html).toContain("Gaming, reddit.com");
    expect(html).toContain("Ending early: request, 1 min wait, phrase");
  });

  it("says Nothing yet and Allow only where they apply", () => {
    const html = renderToStaticMarkup(
      <ProfileTile p={{ ...newProfile(), id: 4, name: "Deep", mode: "allow_only", categories: [], endEarly: "allow" }} onOpen={noop} />,
    );
    expect(html).toContain("Allow only");
    expect(html).toContain("Nothing yet");
    expect(html).toContain("Can end any time");
  });

  it("opens a saved profile in a dialog titled with its name", () => {
    const html = renderToStaticMarkup(<ProfileDialog profile={study} onClose={noop} onDone={noop} />);
    expect(html).toContain('role="dialog"');
    expect(html).toMatch(/<h1[^>]*>Study Mode<\/h1>/);
  });

  it("titles a blank profile New profile", () => {
    const html = renderToStaticMarkup(<ProfileDialog profile={newProfile()} onClose={noop} onDone={noop} />);
    expect(html).toMatch(/<h1[^>]*>New profile<\/h1>/);
  });
});

const limit = (over: Partial<LimitStatus> = {}): LimitStatus => ({
  id: 1,
  targetType: "website",
  targetId: 7,
  name: "youtube.com",
  key: "youtube.com",
  color: "#f00",
  dailyLimitSecs: 3600,
  warnPct: 80,
  action: "block",
  enabled: true,
  usedSecs: 600,
  extraSecs: 0,
  overridesUsed: 0,
  path: "",
  scope: null,
  reach: "all",
  othersSecs: 0,
  label: null,
  members: [],
  baseLimitSecs: 3600,
  daySecs: [],
  period: "day",
  ...over,
});
const row = (l: LimitStatus) =>
  renderToStaticMarkup(
    <ul>
      <LimitRow l={l} onEdit={noop} onChange={noop} onError={noop} />
    </ul>,
  );

describe("usage limits", () => {
  it("shows the day's +15 min extensions next to Add limit", () => {
    const html = renderToStaticMarkup(<LimitsActions perDay={2} onAdd={noop} />);
    expect(html).toContain("+15 min extensions: 2 a day");
    expect(html).toContain("Add limit");
  });

  it("needs a second click to delete a limit", () => {
    const html = row(limit());
    expect(html).toContain("Delete…");
    expect(html).not.toContain("Delete limit");
  });

  it("shows the tags, the time left and every control", () => {
    const html = row(limit());
    for (const s of ["blocks", "all devices", "50m left", 'role="switch"', 'aria-label="Edit limit for youtube.com"']) expect(html).toContain(s);
    expect(html).not.toContain("+15 min");
  });

  it("offers +15 min once a blocking limit is reached", () => {
    const html = row(limit({ usedSecs: 3600 }));
    expect(html).toContain("Reached");
    expect(html).toContain("+15 min");
    expect(html).toContain("bg-distraction-soft");
  });
});
