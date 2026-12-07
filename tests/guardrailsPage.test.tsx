import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ProfileDialog, ProfileTile } from "../src/components/guardrails/ProfileTiles";
import { newProfile } from "../src/components/session/profile";
import type { Profile } from "../src/lib/types";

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
