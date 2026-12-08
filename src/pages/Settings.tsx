import { useState } from "react";
import { UpdatesCard } from "../components/Updates";
import { api, isTauri } from "../lib/api";
import { useLoad } from "../lib/hooks";
import type { Theme } from "../lib/types";
import { Card, ErrorNote, PageHeader, Segmented } from "../components/ui";
import { SyncSettings } from "../components/SyncSettings";
import { PhoneAccessCard, PhoneBlockingCard, PhoneSitesCard } from "../components/PhoneAccess";
import { isPhone, usePlatform } from "../lib/platform";
import { AdminModeCard } from "../components/settings/AdminModeCard";
import { NotificationsCard } from "../components/settings/NotificationsCard";
import { PrivacyCard } from "../components/settings/PrivacyCard";
import { TrackingCard } from "../components/settings/TrackingCard";
import { WebsiteTrackingCard } from "../components/settings/WebsiteTrackingCard";
import { SettingRow, type Run } from "../components/settings/shared";

export default function Settings({ onThemeChange }: { onThemeChange: (t: Theme) => void }) {
  const { data: s, error, reload } = useLoad(() => api.settings(), []);
  // Windows-only settings (tracker, start with Windows, administrator mode,
  // browser extension) don't apply on phones.
  const phone = isPhone(usePlatform());
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const run: Run = async (fn, ok) => {
    setActionError(null);
    try {
      const result = await fn();
      if (ok) setNotice(typeof ok === "string" ? ok : ok(result));
      reload();
    } catch (e) {
      setActionError(String(e));
    }
  };

  if (!s) return <ErrorNote error={error} />;

  return (
    <>
      <PageHeader title="Settings" subtitle={!isTauri ? "Browser preview — changes use sample data only." : undefined} />
      <ErrorNote error={error ?? actionError} />
      {notice && (
        <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-200">
          {notice}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <PhoneAccessCard />
        <PhoneBlockingCard />
        <PhoneSitesCard />
        {!phone && <TrackingCard s={s} run={run} />}
        {!phone && <AdminModeCard run={run} />}
        <NotificationsCard s={s} run={run} phone={phone} />
        {!phone && <WebsiteTrackingCard s={s} run={run} />}
        <UpdatesCard />

        <Card title="Appearance">
          <SettingRow title="Theme">
            <Segmented<Theme>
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
        </Card>

        <SyncSettings />

        <PrivacyCard s={s} run={run} />
      </div>
    </>
  );
}
