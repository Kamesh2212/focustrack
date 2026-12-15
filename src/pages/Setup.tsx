import { api } from "../lib/api";
import { logged } from "../lib/logged";
import { openPage } from "../lib/nav";
import { useLoad } from "../lib/hooks";
import { PageHeader } from "../components/PageHeader";
import { Card, Toggle } from "../components/ui";
import { useAppBlocking } from "../components/phone/appBlocking";
import { useSiteBlocking } from "../components/phone/siteBlocking";
import { usePhoneAccess } from "../components/phone/usageAccess";
import { AppBlockingRow, ScreenTimeRow, SetupRow, SiteBlockingRow, Wide } from "../components/phone/setupRows";
import { StayRunningCard } from "../components/phone/stayRunning";

/** First run on a phone (#137): each permission with its real state. All optional. */
export default function Setup() {
  const usage = usePhoneAccess();
  const blocking = useAppBlocking();
  const sites = useSiteBlocking();
  const settings = useLoad(() => api.settings(), []);
  const leave = () => openPage("dashboard");

  const setNotifications = async (on: boolean) => {
    try {
      await api.setNotificationsEnabled(on);
      // Android's own permission is asked once, when first needed.
      if (on) await api.ensurePhoneNotifications();
    } catch (e) {
      logged("Setup: notifications")(e);
    }
    settings.reload();
  };

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-3">
      <PageHeader
        eyebrow="Three permissions, each optional"
        title="Set up this phone"
        back={{ label: "Back to Today", onClick: leave }}
        className="mb-0"
      />
      <ScreenTimeRow granted={usage.granted} onOpen={usage.open} />
      <AppBlockingRow b={blocking} />
      <SiteBlockingRow v={sites} />
      <Card className="!p-4">
        <SetupRow title="Notifications" desc="Limit warnings, focus timer, goal reminders.">
          {settings.data && (
            <label className="flex h-11 w-11 shrink-0 items-center justify-center">
              <Toggle label="Notifications" checked={settings.data.notificationsEnabled} onChange={setNotifications} />
            </label>
          )}
        </SetupRow>
      </Card>
      <StayRunningCard b={blocking} />
      <Wide variant="primary" onClick={leave}>
        Done
      </Wide>
    </div>
  );
}
