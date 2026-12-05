import { useEffect, useState } from "react";
import { BarChart3, Timer, User, type LucideIcon } from "lucide-react";
import { api, isTauri } from "./lib/api";
import { logged } from "./lib/logged";
import type { Theme } from "./lib/types";
import { SECTIONS, SETTINGS_PAGES, isPage, sectionOf, tabOf, type PageId, type SectionId } from "./lib/nav";
import { Segmented, cx } from "./components/ui";
import { isPhone, usePlatform } from "./lib/platform";
import { UpdateBanner } from "./components/Updates";
import { QuitDialog } from "./components/QuitGuard";
import { useTouchTooltipReset } from "./components/charts";
import Dashboard from "./pages/Dashboard";
import Today from "./pages/Today";
import Applications from "./pages/Applications";
import Reports from "./pages/Reports";
import Progress from "./pages/Progress";
import Profile from "./pages/Profile";
import Blocking from "./pages/Blocking";
import History from "./pages/History";
import Websites from "./pages/Websites";
import Limits from "./pages/Limits";
import Focus from "./pages/Focus";
import Study from "./pages/Study";
import Notes from "./pages/Notes";
import { useMusicController } from "./components/FocusMusic";
import Settings from "./pages/Settings";

const ICONS: Record<SectionId, LucideIcon> = { productivity: Timer, analytics: BarChart3, profile: User };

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
  const hash = window.location.hash.slice(1);
  return isPage(hash) ? hash : "dashboard";
}

export default function App() {
  const [page, setPage] = useState<PageId>(initialPage);
  const phone = isPhone(usePlatform());
  useTouchTooltipReset();
  // The footer says where data lives: only on this device, or synced.
  const [synced, setSynced] = useState(false);
  useEffect(() => {
    const load = () => api.syncStatus().then((st) => setSynced(Boolean(st.signedIn && st.enabled))).catch(logged("App: sync status"));
    load();
    const t = setInterval(load, 60000);
    return () => clearInterval(t);
  }, []);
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

  // Dashboard widgets can open other pages.
  useEffect(() => {
    const onNav = (e: Event) => {
      const id = (e as CustomEvent<string>).detail;
      if (isPage(id)) go(id);
    };
    window.addEventListener("ft-navigate", onNav);
    return () => window.removeEventListener("ft-navigate", onNav);
  }, []);

  const section = sectionOf(page);
  const tab = tabOf(page);
  const logo = (
    <div className="flex items-center gap-2.5">
      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white">
        <Timer size={18} />
      </div>
      <span className="text-lg font-semibold tracking-tight">FocusTrack</span>
    </div>
  );
  const footer = `v${__APP_VERSION__} · ${
    !isTauri
      ? "Browser preview (sample data)"
      : synced
        ? "Synced, end-to-end encrypted"
        : phone
          ? "All data stays on this phone"
          : "All data stays on this PC"
  }`;
  return (
    <div className="flex h-full flex-col md:flex-row">
      <header className="border-b border-slate-200 bg-white px-4 pb-2.5 pt-[max(0.625rem,var(--ft-inset-top,env(safe-area-inset-top)))] md:hidden dark:border-slate-800 dark:bg-slate-900">
        <button type="button" onClick={() => go("dashboard")} className="rounded-lg" aria-label="FocusTrack: open Today">
          {logo}
        </button>
      </header>
      <nav aria-label="Main" className="hidden w-52 shrink-0 flex-col border-r border-slate-200 bg-white px-3 py-5 md:flex dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-6 px-2">{logo}</div>
        <ul className="space-y-1">
          {SECTIONS.map(({ id, label, home }) => {
            const Icon = ICONS[id];
            return (
              <li key={id}>
                <button
                  type="button"
                  onClick={() => go(home)}
                  aria-current={section.id === id ? "page" : undefined}
                  className={cx(
                    "flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors",
                    section.id === id
                      ? "bg-indigo-50 font-medium text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300"
                      : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800",
                  )}
                >
                  <Icon size={18} />
                  {label}
                </button>
              </li>
            );
          })}
        </ul>
        <div className="mt-auto px-2 text-xs text-slate-400">{footer}</div>
      </nav>
      <main className="min-h-0 min-w-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-6xl px-4 py-5 md:px-8 md:py-7">
          <UpdateBanner />
          <QuitDialog />
          {page !== "profile" && (
            <div className="mb-5 flex gap-1 overflow-x-auto overflow-y-hidden border-b border-slate-200 dark:border-slate-800" role="tablist" aria-label={section.label}>
              {section.tabs.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={tab === t.id}
                  onClick={() => go(t.id)}
                  className={cx(
                    "whitespace-nowrap border-b-2 px-3 py-2 text-sm transition-colors",
                    tab === t.id
                      ? "border-indigo-600 font-medium text-indigo-700 dark:border-indigo-400 dark:text-indigo-300"
                      : "border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200",
                  )}
                >
                  {t.label}
                </button>
              ))}
            </div>
          )}
          {tab === "settings" && (
            <div className="mb-5 overflow-x-auto">
              <Segmented<PageId> value={page} onChange={go} options={SETTINGS_PAGES.map((x) => ({ value: x.id, label: x.label }))} />
            </div>
          )}
          {page === "dashboard" && <Today />}
          {page === "overview" && <Dashboard />}
          {page === "applications" && <Applications />}
          {page === "reports" && <Reports />}
          {page === "progress" && <Progress />}
          {page === "profile" && <Profile />}
          {page === "blocking" && <Blocking />}
          {page === "history" && <History />}
          {page === "settings" && <Settings onThemeChange={setTheme} />}
          {page === "websites" && <Websites />}
          {page === "limits" && <Limits />}
          {page === "focus" && <Focus />}
          {page === "study" && <Study />}
          {page === "notes" && <Notes />}
        </div>
      </main>
      {/* Phones and narrow windows: the destinations at the bottom, in reach. */}
      <nav aria-label="Main" className="flex shrink-0 border-t border-slate-200 bg-white pb-[var(--ft-inset-bottom,env(safe-area-inset-bottom))] md:hidden dark:border-slate-800 dark:bg-slate-900">
        {SECTIONS.map(({ id, label, home }) => {
          const Icon = ICONS[id];
          return (
            <button
              key={id}
              type="button"
              onClick={() => go(home)}
              aria-current={section.id === id ? "page" : undefined}
              className={cx("flex flex-1 flex-col items-center gap-0.5 py-2 text-xs", section.id === id ? "font-medium text-indigo-600 dark:text-indigo-300" : "text-slate-500")}
            >
              <Icon size={20} />
              {label}
            </button>
          );
        })}
      </nav>
    </div>
  );
}
