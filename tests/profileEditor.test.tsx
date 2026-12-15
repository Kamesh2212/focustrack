import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ProfileEditor } from "../src/components/session/ProfileEditor";
import { addProfileItem, newProfile, profileError, toggleCategory } from "../src/components/session/profile";
import type { Profile } from "../src/lib/types";

const noop = () => {};
const render = (initial: Profile) => renderToStaticMarkup(<ProfileEditor initial={initial} onDone={noop} onCancel={noop} />);
const saved: Profile = { ...newProfile(), id: 7, name: "Study Mode", apps: ["steam.exe"], sites: ["twitch.tv"] };

describe("ProfileEditor", () => {
  it("shows the sections, chips with remove buttons and the add field", () => {
    const html = render(saved);
    for (const s of ["Name", "How it works", "Categories", "Apps and websites", "Ending a session early", "Open blocked items during breaks"]) {
      expect(html).toContain(s);
    }
    expect(html).toContain('aria-label="Remove steam.exe"');
    expect(html).toContain('aria-label="Remove twitch.tv"');
    expect(html).toContain('placeholder="Add discord.exe, tiktok.com…"');
    expect(html).toContain("The strictest. Good for Deep Focus.");
  });

  it("marks the chosen categories pressed", () => {
    const html = render(saved);
    expect(html).toMatch(/aria-pressed="true"[^>]*>Gaming</);
    expect(html).toMatch(/aria-pressed="false"[^>]*>Study</);
  });

  it("offers Delete… for a saved profile only, never a builtin one", () => {
    expect(render(saved)).toContain("Delete…");
    expect(render(newProfile())).not.toContain("Delete…");
    expect(render({ ...saved, builtin: true })).not.toContain("Delete…");
  });
});

describe("profile edits", () => {
  it("needs a name", () => {
    expect(profileError(newProfile())).toBe("Give the profile a name.");
    expect(profileError({ ...newProfile(), name: "  " })).toBe("Give the profile a name.");
    expect(profileError(saved)).toBeNull();
  });

  it("toggles a category", () => {
    expect(toggleCategory(saved, "Gaming").categories).not.toContain("Gaming");
    expect(toggleCategory(saved, "Study").categories).toContain("Study");
  });

  it("sorts what's typed into apps and sites", () => {
    const p = newProfile();
    expect(addProfileItem(p, "Discord.exe", []).apps).toEqual(["discord.exe"]);
    expect(addProfileItem(p, "https://www.reddit.com/r/x", []).sites).toEqual(["reddit.com"]);
    expect(addProfileItem(p, "spotify", ["spotify"]).apps).toEqual(["spotify"]);
    expect(addProfileItem(p, "   ", [])).toBe(p);
    expect(addProfileItem(saved, "twitch.tv", []).sites).toEqual(["twitch.tv"]);
  });

  // The phone has no installed-app list, so the package name has to say it's an app.
  it("reads an Android package name as an app, not a website", () => {
    const p = newProfile();
    expect(addProfileItem(p, "com.miui.calculator", []).apps).toEqual(["com.miui.calculator"]);
    for (const site of ["app.notion.so", "google.com", "com.example.co.uk.org"]) {
      expect(addProfileItem(p, site, []).apps).toEqual([]);
    }
  });
});
