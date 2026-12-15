// Phones: the settings rows about Android's permissions.
import { useState, type ReactNode } from "react";
import { api } from "../../lib/api";
import { AppBlockingDetails, useAppBlocking } from "../phone/appBlocking";
import { useProtection } from "../phone/protection";
import { SiteBlockingDetails, useSiteBlocking } from "../phone/siteBlocking";
import { HIDE_RECENTS, StaySteps } from "../phone/stayRunning";
import { usePhoneAccess } from "../phone/usageAccess";
import { Button, Toggle } from "../ui";
import { SettingRow, type CardProps, type Run } from "./shared";

/** Usage access, pausing, and reading screen time now. */
export function PhoneTrackingRows({ s, run }: CardProps) {
  const { phone, granted, open } = usePhoneAccess();
  if (!phone) return null;
  return (
    <>
      <SettingRow
        title="Phone screen time"
        desc={
          granted
            ? "Usage access is on."
            : "Usage access is off. Android only shares which app is open and for how long, never what you do in it."
        }
        keywords="usage access permission tracking"
      >
        <Button size="touch" onClick={open}>
          {granted ? "Manage" : "Turn on"}
        </Button>
      </SettingRow>
      <SettingRow
        title="Track this phone"
        desc="When paused, nothing is recorded. Limits and focus sessions still block."
        keywords="pause tracking"
      >
        <Toggle touch label="Track this phone" checked={!s.paused} onChange={(on) => run(() => api.setPaused(!on))} />
      </SettingRow>
      {granted && (
        <SettingRow title="Import screen time" desc="Also happens each time you open FocusTrack." keywords="refresh sync usage">
          <Button size="touch" onClick={() => run(() => api.importPhoneUsage(), "Screen time imported.")}>
            Import now
          </Button>
        </SettingRow>
      )}
    </>
  );
}

/** App blocking, and keeping Android from stopping it. */
export function PhoneBlockingRows({ children }: { children?: ReactNode }) {
  const b = useAppBlocking();
  const [steps, setSteps] = useState(false);
  const { phone, st, on, stopped, asking, open, ask, setHideRecents } = b;
  const hideRecents = st?.hideRecents ?? true;
  if (!phone) return null;
  return (
    <>
      <SettingRow
        title="App blocking on this phone"
        desc={stopped ? "Stopped by Android" : on ? "Running" : "Off"}
        keywords="accessibility block apps"
        below={<AppBlockingDetails b={b} xiaomiTips={false} />}
      >
        {!asking && (
          <Button size="touch" onClick={on ? open : ask}>
            {on ? "Manage" : "Turn on"}
          </Button>
        )}
      </SettingRow>
      {children}
      <SettingRow
        title="Stay running"
        desc="Autostart and battery steps (Xiaomi and similar)."
        keywords="xiaomi autostart battery keep alive stop"
        below={
          steps && (
            <div className="text-xs text-muted">
              <StaySteps hideRecents={hideRecents} />
            </div>
          )
        }
      >
        <Button size="touch" onClick={() => setSteps(!steps)}>
          {steps ? "Hide steps" : "Show steps"}
        </Button>
      </SettingRow>
      <SettingRow title={HIDE_RECENTS.title} desc={HIDE_RECENTS.desc} keywords="recents swipe away task list">
        {st && <Toggle touch label={HIDE_RECENTS.title} checked={hideRecents} onChange={setHideRecents} />}
      </SettingRow>
    </>
  );
}

/** The reminders about blocking that was switched off outside FocusTrack. */
export function PhoneProtectionRow({ run }: { run: Run }) {
  const { phone, data, reload } = useProtection();
  if (!phone) return null;
  return (
    <SettingRow
      title="Warn when protection is off"
      desc="A notification and a banner when app blocking, usage access or website blocking is switched off."
      keywords="reminder accessibility usage access vpn"
    >
      <Toggle
        touch
        label="Warn when protection is off"
        checked={data?.reminders ?? true}
        onChange={(on) => run(() => api.setPhoneProtectionReminders(on)).then(reload)}
      />
    </SettingRow>
  );
}

/** Website blocking through the on-phone VPN, and why there is no extension here. */
export function PhoneSiteRows() {
  const v = useSiteBlocking();
  const { phone, s, asking, set, ask } = v;
  return (
    <>
      {phone && s && (
        <SettingRow
          title="Website blocking on this phone"
          desc={s.enabled && !s.running ? "Starting…" : "Uses a VPN that stays on this phone."}
          keywords="sites browser block vpn"
          below={<SiteBlockingDetails v={v} />}
        >
          <Toggle
            touch
            label="Website blocking on this phone"
            checked={s.enabled || asking}
            onChange={() => (s.enabled ? set(false) : asking ? v.cancel() : ask())}
          />
        </SettingRow>
      )}
      <SettingRow title="Browser extension" desc="Android browsers can't run it. Pair it on your computer." keywords="chrome sites" />
    </>
  );
}
