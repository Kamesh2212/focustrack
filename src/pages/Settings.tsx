import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { UpdateRows } from "../components/Updates";
import { api, isTauri } from "../lib/api";
import { useLoad } from "../lib/hooks";
import type { AdminMode, BrowserStatus, Settings as SettingsT, Theme } from "../lib/types";
import { ErrorNote, Segmented } from "../components/ui";
import { PageHeader } from "../components/PageHeader";
import { SyncRows } from "../components/SyncSettings";
import { PhoneAccessCard } from "../components/phone/usageAccess";
import { PhoneBlockingCard } from "../components/phone/appBlocking";
import { PhoneSitesCard } from "../components/phone/siteBlocking";
import { isPhone, usePlatform } from "../lib/platform";
import { AdminWarning } from "../components/settings/AdminWarning";
import { BlockingRows } from "../components/settings/BlockingRows";
import { BrowserRows } from "../components/settings/BrowserRows";
import { NotificationRows } from "../components/settings/NotificationRows";
import { PrivacyNote, PrivacyRows } from "../components/settings/PrivacyRows";
import { SettingsNav } from "../components/settings/SettingsNav";
import { TrackingRows } from "../components/settings/TrackingRows";
import { SettingBlock, SettingRow, SettingsGroup, SettingsSearch, type BrowserLoad, type Run } from "../components/settings/shared";

/** The groups, in order: they drive both the section nav and the page. */
export const GROUPS = [
  { id: "tracking", title: "Tracking" },
  { id: "blocking", title: "Blocking" },
  { id: "notifications", title: "Notifications" },
  { id: "browsers", title: "Browsers and websites" },
  { id: "sync", title: "Account and sync" },
  { id: "privacy", title: "Privacy and data" },
  { id: "appearance", title: "Appearance" },
  { id: "updates", title: "Updates" },
] as const;

export type GroupId = (typeof GROUPS)[number]["id"];

export interface SettingsBodyProps {
  s: SettingsT;
  run: Run;
  phone: boolean;
  /** Administrator mode, loaded once for the warning and its row (null on phones and while loading). */
  admin: AdminMode | null;
  browser: BrowserLoad;
  onThemeChange: (t: Theme) => void;
  /** Above the groups: errors and the note after a change. */
  top?: ReactNode;
  /** The search to start with (tests). */
  initialQuery?: string;
}

/** The groups that have rows showing, read from the page itself. */
function useShownGroups(root: RefObject<HTMLDivElement | null>): string[] | null {
  const [shown, setShown] = useState<string[] | null>(null);
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const read = () => {
      const ids = [...el.querySelectorAll<HTMLElement>("[data-settings-group]")]
        .filter((g) => g.querySelector("[data-setting-row]"))
        .map((g) => g.dataset.settingsGroup ?? "");
      setShown((prev) => (prev && prev.join() === ids.join() ? prev : ids));
    };
    read();
    const mo = new MutationObserver(read);
    mo.observe(el, { childList: true, subtree: true });
    return () => mo.disconnect();
  }, [root]);
  return shown;
}

/** Search, the section nav and the eight groups. */
export function SettingsBody({ s, run, phone, admin, browser, onThemeChange, top, initialQuery = "" }: SettingsBodyProps) {
  const [query, setQuery] = useState(initialQuery);
  const [current, setCurrent] = useState<string>(GROUPS[0].id);
  const column = useRef<HTMLDivElement>(null);
  const shown = useShownGroups(column);
  const visible = GROUPS.filter((g) => !shown || shown.includes(g.id));

  const pick = (id: string) => {
    setCurrent(id);
    document.getElementById(`settings-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="flex flex-wrap items-start gap-8">
      <SettingsNav groups={visible} current={current} onPick={pick} query={query} onQuery={setQuery} />
      <div ref={column} className="flex min-w-0 flex-[999_1_560px] flex-col gap-7">
        {!phone && <AdminWarning admin={admin} run={run} />}
        {top}
        <SettingsSearch.Provider value={query}>
          <SettingsGroup
            id="tracking"
            title="Tracking"
            before={
              phone && (
                <SettingBlock title="Phone screen time" keywords="usage access permission tracking">
                  <PhoneAccessCard />
                </SettingBlock>
              )
            }
          >
            {!phone && <TrackingRows s={s} run={run} />}
          </SettingsGroup>

          <SettingsGroup
            id="blocking"
            title="Blocking"
            before={
              phone && (
                <SettingBlock title="App blocking on this phone" keywords="accessibility block apps">
                  <PhoneBlockingCard />
                </SettingBlock>
              )
            }
          >
            {!phone && <BlockingRows s={s} run={run} admin={admin} browser={browser} />}
          </SettingsGroup>

          <SettingsGroup id="notifications" title="Notifications">
            <NotificationRows s={s} run={run} phone={phone} />
          </SettingsGroup>

          <SettingsGroup
            id="browsers"
            title="Browsers and websites"
            before={
              phone && (
                <SettingBlock title="Website blocking on this phone" keywords="sites browser block">
                  <PhoneSitesCard />
                </SettingBlock>
              )
            }
          >
            {!phone && <BrowserRows s={s} run={run} browser={browser} />}
          </SettingsGroup>

          <SettingsGroup id="sync" title="Account and sync">
            <SyncRows />
          </SettingsGroup>

          <SettingsGroup id="privacy" title="Privacy and data" before={!query && <PrivacyNote />}>
            <PrivacyRows s={s} run={run} />
          </SettingsGroup>

          <SettingsGroup id="appearance" title="Appearance">
            <SettingRow title="Theme" desc="Follows Windows unless you pick one." keywords="dark light mode colour color">
              <Segmented<Theme>
                label="Theme"
                value={s.theme}
                onChange={(t) => {
                  onThemeChange(t);
                  run(() => api.setTheme(t));
                }}
                options={[
                  { value: "system", label: "System" },
                  { value: "light", label: "Light" },
                  { value: "dark", label: "Dark" },
                ]}
              />
            </SettingRow>
          </SettingsGroup>

          <SettingsGroup id="updates" title="Updates">
            <UpdateRows />
          </SettingsGroup>
        </SettingsSearch.Provider>
        {query.trim() && shown?.length === 0 && (
          <p className="py-6 text-center text-sm text-muted">No settings match “{query.trim()}”.</p>
        )}
      </div>
    </div>
  );
}

export default function Settings({ onThemeChange }: { onThemeChange: (t: Theme) => void }) {
  const { data: s, error, reload } = useLoad(() => api.settings(), []);
  // Windows-only settings (tracker, start with Windows, administrator mode,
  // browser extension) don't apply on phones.
  const platform = usePlatform();
  const phone = isPhone(platform);
  const windows = platform !== null && !phone;
  const admin = useLoad(() => (windows ? api.adminMode() : Promise.resolve(null)), [windows], 15000);
  const browser = useLoad<BrowserStatus | null>(() => (windows ? api.browserStatus() : Promise.resolve(null)), [windows], 10000);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const run: Run = async (fn, ok) => {
    setActionError(null);
    try {
      const result = await fn();
      if (ok) setNotice(typeof ok === "string" ? ok : ok(result));
      reload();
      if (windows) admin.reload();
    } catch (e) {
      setActionError(String(e));
    }
  };

  // The title (and the phone's tabs) show while the settings load, and if they can't.
  if (!s)
    return (
      <>
        <PageHeader title="Settings" />
        <ErrorNote error={error} />
      </>
    );

  return (
    <>
      <PageHeader title="Settings" subtitle={!isTauri ? "Browser preview — changes use sample data only." : undefined} />
      <SettingsBody
        s={s}
        run={run}
        phone={phone}
        admin={admin.data}
        browser={browser}
        onThemeChange={onThemeChange}
        top={
          <>
            <ErrorNote error={error ?? actionError} />
            {notice && (
              <div role="status" className="rounded-[14px] bg-ok-soft px-4 py-2.5 text-sm text-ok-ink">
                {notice}
              </div>
            )}
          </>
        }
      />
    </>
  );
}
