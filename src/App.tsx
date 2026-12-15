import { useEffect, useState } from "react";
import { useBackToClose } from "./lib/hooks";
import { api, isTauri } from "./lib/api";
import { logged } from "./lib/logged";
import type { Theme } from "./lib/types";
import { PHONE_INSETS, PLACES, PageContext, isSubpage, openPage, pageFrom, placeOf, type PageId, type Place } from "./lib/nav";
import { isPhone, usePlatform } from "./lib/platform";
import { markSetupShown, setupShown, shouldOpenSetup } from "./lib/setup";
import { UpdateBanner } from "./components/Updates";
import { InterruptionNotice } from "./components/InterruptionNotice";
import { QuitDialog } from "./components/QuitGuard";
import { CommandPalette } from "./components/CommandPalette";
import { PhoneSearch } from "./components/PhoneSearch";
import { Logo } from "./components/Logo";
import { BottomNav, Rail } from "./components/Rail";
import { PlaceTabs } from "./components/PageHeader";
import { useTouchTooltipReset } from "./components/charts";
import { cx } from "./components/ui";
import Insights from "./pages/Insights";
import Today from "./pages/Today";
import AppsSites from "./pages/AppsSites";
import Progress from "./pages/Progress";
import Blocking from "./pages/Blocking";
import History from "./pages/History";
import Devices from "./pages/Devices";
import Focus from "./pages/Focus";
import Study from "./pages/Study";
import Notes from "./pages/Notes";
import NewSession from "./pages/NewSession";
import { useMusicController } from "./components/FocusMusic";
import Settings from "./pages/Settings";
import Setup from "./pages/Setup";

function useTheme(): [Theme, (t: Theme) => void] {
  const [theme, setTheme] = useState<Theme>("system");

  useEffect(() => {
    api.settings().then((s) => setTheme(s.theme)).catch(logged("App: theme"));
  }, []);

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const dark = theme === "dark" || (theme === "system" && media.matches);
      document.documentElement.classList.toggle("dark", dark);
    };
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [theme]);

  return [theme, setTheme];
}

function initialPage(): PageId {
  return pageFrom(window.location.hash.slice(1)) ?? "dashboard";
}

/** Setup is for phones: opens it on first run, and leaves it on a computer. */
function useSetupRoute(platform: string | null, page: PageId) {
  useEffect(() => {
    if (platform && !isPhone(platform) && page === "setup") openPage("dashboard");
  }, [platform, page]);

  useEffect(() => {
    if (!isPhone(platform) || setupShown()) return;
    api
      .phoneUsageAccess()
      .then((granted) => {
        // The page as it is now: a notification may have opened another one.
        if (!shouldOpenSetup({ phone: true, granted, shown: setupShown(), page: initialPage() })) return;
        markSetupShown();
        openPage("setup");
      })
      .catch(logged("App: first-run setup"));
  }, [platform]);
}

/** Whether tracking is paused, and whether data is synced: shown under the rail. */
function useTrackingStatus() {
  const [paused, setPaused] = useState(false);
  const [synced, setSynced] = useState(false);
  useEffect(() => {
    const load = () => {
      api.settings().then((s) => setPaused(s.paused)).catch(logged("App: tracking state"));
      api.syncStatus().then((st) => setSynced(Boolean(st.signedIn && st.enabled))).catch(logged("App: sync status"));
    };
    load();
    const t = setInterval(load, 60000);
    // The tray can pause tracking: look again when the window comes back.
    window.addEventListener("focus", load);
    return () => {
      clearInterval(t);
      window.removeEventListener("focus", load);
    };
  }, []);
  return { paused, synced };
}

/** Phones: Back leaves New session and Setup for Today, not the app. */
function useSubpageBack(open: boolean) {
  const screen = useBackToClose(() => openPage("dashboard"));
  useEffect(() => {
    if (open) screen.show();
    else screen.drop();
  }, [open, screen]);
}

export default function App() {
  const [page, setPage] = useState<PageId>(initialPage);
  const platform = usePlatform();
  const phone = isPhone(platform);
  useTouchTooltipReset();
  const { paused, synced } = useTrackingStatus();
  useMusicController();

  // Keep clear of the phone's status and navigation bars.
  useEffect(() => {
    if (!phone) return;
    const apply = () =>
      api
        .insets()
        .then(({ top, bottom }) => {
          document.documentElement.style.setProperty("--ft-inset-top", `${top}px`);
          document.documentElement.style.setProperty("--ft-inset-bottom", `${bottom}px`);
        })
        .catch(logged("App: screen insets"));
    apply();
    // The first measurement can arrive just after start-up.
    const again = window.setTimeout(apply, 800);
    // Started behind the lock screen, the system bars measure 0: measure again
    // when the app comes to the front (and once more when the bars are drawn).
    const front = () => {
      if (document.visibilityState !== "visible") return;
      apply();
      window.setTimeout(apply, 800);
    };
    window.addEventListener("resize", front);
    window.addEventListener("focus", front);
    document.addEventListener("visibilitychange", front);
    return () => {
      window.clearTimeout(again);
      window.removeEventListener("resize", front);
      window.removeEventListener("focus", front);
      document.removeEventListener("visibilitychange", front);
    };
  }, [phone]);
  const [, setTheme] = useTheme();

  const go = (id: PageId) => {
    setPage(id);
    window.history.replaceState(null, "", `#${id}`);
    document.querySelector("main")?.scrollTo({ top: 0 });
  };

  // Cards and notices can open other pages (openPage).
  useEffect(() => {
    const onNav = (e: Event) => {
      const id = pageFrom((e as CustomEvent<string>).detail);
      if (id) go(id);
    };
    window.addEventListener("ft-navigate", onNav);
    return () => window.removeEventListener("ft-navigate", onNav);
  }, []);

  useSetupRoute(platform, page);
  useSubpageBack(phone && isSubpage(page));

  const place = placeOf(page);
  const pick = (p: Place) => go(p.tabs[0].id);
  // Where data lives: only on this device, or synced.
  const note = `FocusTrack ${__APP_VERSION__} · ${
    !isTauri
      ? "Browser preview (sample data)"
      : synced
        ? "Synced, end-to-end encrypted"
        : phone
          ? "All data stays on this phone"
          : "All data stays on this PC"
  }`;
  return (
    <PageContext.Provider value={{ page, phone }}>
      {/* Phones have no logo header: keep clear of the system bars here. */}
      <div className={cx("flex h-full flex-col md:flex-row", phone && PHONE_INSETS)}>
        {!phone && (
          <header className="border-b border-line bg-surface px-4 pb-2.5 pt-[max(0.625rem,var(--ft-inset-top,env(safe-area-inset-top)))] md:hidden">
            <button type="button" onClick={() => pick(PLACES[0])} className="rounded-xl" aria-label="FocusTrack: open Today">
              <Logo withName />
            </button>
          </header>
        )}
        <Rail current={place.id} onPick={pick} paused={paused} note={note} />
        <main className="relative min-h-0 min-w-0 flex-1 overflow-y-auto">
          <div className="mx-auto max-w-[1352px] px-4 py-5 md:px-10 md:py-6">
            <UpdateBanner />
            <InterruptionNotice />
            <QuitDialog />
            {!phone && !isSubpage(page) && <PlaceTabs place={place} page={page} onPick={go} />}
            {page === "dashboard" && <Today />}
            {page === "overview" && <Insights />}
            {page === "applications" && <AppsSites />}
            {page === "progress" && <Progress />}
            {page === "blocking" && <Blocking />}
            {page === "history" && <History />}
            {page === "devices" && <Devices />}
            {page === "settings" && <Settings onThemeChange={setTheme} />}
            {page === "focus" && <Focus />}
            {page === "study" && <Study />}
            {page === "notes" && <Notes />}
            {page === "session" && <NewSession />}
            {page === "setup" && phone && <Setup />}
            {phone && <p className="mt-8 text-center text-xs text-muted">{note}</p>}
          </div>
        </main>
        <BottomNav current={place.id} onPick={pick} phone={phone} />
        {phone ? <PhoneSearch /> : <CommandPalette />}
      </div>
    </PageContext.Provider>
  );
}
