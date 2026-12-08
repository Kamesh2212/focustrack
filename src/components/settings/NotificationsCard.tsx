import { Bell } from "lucide-react";
import { api } from "../../lib/api";
import { Button, Card, Toggle } from "../ui";
import { SettingRow, SELECT, type CardProps } from "./shared";

const BREAK_OPTIONS = [0, 45, 60, 90, 120, 180];

/** Notifications, quotes, the media card and reminders. */
export function NotificationsCard({ s, run, phone }: CardProps & { phone: boolean }) {
  return (
    <Card title="Notifications">
      <SettingRow
        title={phone ? "Notifications" : "Desktop notifications"}
        desc={
          phone
            ? "Limit warnings, limits reached and goal reminders appear as phone notifications."
            : "Limit warnings, limits reached and break reminders appear as Windows notifications."
        }
      >
        <Toggle label="Notifications" checked={s.notificationsEnabled} onChange={(on) => run(() => api.setNotificationsEnabled(on))} />
      </SettingRow>
      <SettingRow
        title="Show motivational quotes"
        desc="A short quote from history about focus, hard work or not giving up, on the blocked-website page and with blocked-app notifications."
      >
        <Toggle label="Show motivational quotes" checked={s.showQuotes} onChange={(on) => run(() => api.setShowQuotes(on))} />
      </SettingRow>
      {!phone && (
      <SettingRow
        title="Timers in Windows' media card"
        desc="Sessions, LeetCode challenges, unlocked apps and Focus first count down live in the card music players use (volume and quick settings, lock screen). Its pause button pauses the session; next switches timers. Your keyboard's media keys may control it too."
      >
        <Toggle label="Timers in Windows' media card" checked={s.mediaCard} onChange={(on) => run(() => api.setMediaCard(on))} />
      </SettingRow>
      )}
      {!phone && (
      <SettingRow title="Break reminder" desc="Remind me after this much continuous computer use. A 5-minute break resets it.">
        <select
          value={s.breakReminderMins}
          onChange={(e) => run(() => api.setBreakReminder(Number(e.target.value)))}
          className={SELECT}
        >
          {BREAK_OPTIONS.map((m) => (
            <option key={m} value={m}>
              {m === 0 ? "Off" : m < 60 ? `${m} minutes` : `${m / 60} hour${m === 60 ? "" : "s"}`}
            </option>
          ))}
        </select>
      </SettingRow>
      )}
      <SettingRow title="Goal reminder" desc="Once a day at this time, remind me about goals that aren't done yet.">
        <select
          value={s.goalReminder}
          onChange={(e) => run(() => api.setGoalReminder(e.target.value))}
          className={SELECT}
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
        title="Test"
        desc={
          phone
            ? "Check that your phone shows FocusTrack notifications (Do Not Disturb can hide them)."
            : "Check that Windows shows FocusTrack notifications (Focus Assist / Do Not Disturb can hide them)."
        }
      >
        <Button onClick={() => run(() => api.testNotification(), "Test notification sent.")}>
          <Bell size={15} /> Send test
        </Button>
      </SettingRow>
    </Card>
  );
}
