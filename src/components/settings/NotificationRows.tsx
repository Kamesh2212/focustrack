import { Bell } from "lucide-react";
import { api } from "../../lib/api";
import { Button, Toggle } from "../ui";
import { SettingRow, SELECT, TOUCH_SELECT, type CardProps } from "./shared";

const BREAK_OPTIONS = [0, 45, 60, 90, 120, 180];

/** Notifications, quotes, the media card and reminders. */
export function NotificationRows({ s, run, phone }: CardProps & { phone: boolean }) {
  return (
    <>
      <SettingRow
        title={phone ? "Notifications" : "Desktop notifications"}
        desc={
          phone
            ? "Limit warnings, limits reached, break and goal reminders, as phone notifications."
            : "Limit warnings, limits reached and break reminders."
        }
        keywords="alerts toast"
      >
        <Toggle touch={phone} label={phone ? "Notifications" : "Desktop notifications"} checked={s.notificationsEnabled} onChange={(on) => run(() => api.setNotificationsEnabled(on))} />
      </SettingRow>
      <SettingRow
        title="Motivational quotes"
        desc="A short quote on the blocked page and with blocked-app notifications."
      >
        <Toggle touch={phone} label="Motivational quotes" checked={s.showQuotes} onChange={(on) => run(() => api.setShowQuotes(on))} />
      </SettingRow>
      {!phone && (
      <SettingRow
        title="Timers in the Windows media card"
        desc="Sessions, LeetCode challenges, unlocked apps and Focus first count down there and on the lock screen. Its pause button pauses the session; next switches timers. Media keys may control them too."
        keywords="media keys lock screen countdown"
      >
        <Toggle label="Timers in the Windows media card" checked={s.mediaCard} onChange={(on) => run(() => api.setMediaCard(on))} />
      </SettingRow>
      )}
      <SettingRow title="Break reminder" desc="After this much continuous use. A 5-minute break resets it.">
        <select
          aria-label="Break reminder"
          value={s.breakReminderMins}
          onChange={(e) => run(() => api.setBreakReminder(Number(e.target.value)))}
          className={phone ? TOUCH_SELECT : SELECT}
        >
          {BREAK_OPTIONS.map((m) => (
            <option key={m} value={m}>
              {m === 0 ? "Off" : m < 60 ? `${m} minutes` : `${m / 60} hour${m === 60 ? "" : "s"}`}
            </option>
          ))}
        </select>
      </SettingRow>
      <SettingRow title="Goal reminder" desc="Once a day, about goals not done yet.">
        <select
          aria-label="Goal reminder"
          value={s.goalReminder}
          onChange={(e) => run(() => api.setGoalReminder(e.target.value))}
          className={phone ? TOUCH_SELECT : SELECT}
        >
          <option value="">Off</option>
          {["17:00", "18:00", "19:00", "20:00", "21:00", "22:00"].map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      </SettingRow>
      <SettingRow
        title="Test notification"
        desc={phone ? "Do Not Disturb can hide them." : "Focus Assist or Do Not Disturb can hide them."}
      >
        <Button size={phone ? "touch" : undefined} onClick={() => run(() => api.testNotification(), "Test notification sent.")}>
          <Bell size={15} /> Send test
        </Button>
      </SettingRow>
    </>
  );
}
