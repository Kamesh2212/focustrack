import { api } from "../../lib/api";
import { Card, Toggle } from "../ui";
import { SettingRow, SELECT, type CardProps } from "./shared";

const IDLE_OPTIONS = [60, 120, 180, 300, 600, 900, 1800];

/** What is tracked, when it counts as idle, start-up, and limit extensions. Windows only. */
export function TrackingCard({ s, run }: CardProps) {
  return (
    <Card title="Tracking">
      <SettingRow title="Track my computer usage" desc="When paused, nothing is recorded except apps and websites that have a usage limit — those keep counting and stay blocked when the limit is reached. Also available from the tray icon.">
        <Toggle label="Tracking enabled" checked={!s.paused} onChange={(on) => run(() => api.setPaused(!on))} />
      </SettingRow>
      <SettingRow
        title="Idle after"
        desc="With no keyboard or mouse input for this long, time counts as idle instead of active."
      >
        <select
          value={s.idleThresholdSecs}
          onChange={(e) => run(() => api.setIdleThreshold(Number(e.target.value)))}
          className={SELECT}
        >
          {IDLE_OPTIONS.map((v) => (
            <option key={v} value={v}>
              {v / 60} minute{v === 60 ? "" : "s"}
            </option>
          ))}
        </select>
      </SettingRow>
      <SettingRow title="Start with Windows" desc="Launches minimised to the tray when you sign in, so tracking is never missed.">
        <Toggle label="Start with Windows" checked={s.autostart} onChange={(on) => run(() => api.setAutostart(on))} />
      </SettingRow>
      <SettingRow
        title="Limit extensions per day"
        desc='How many times a day you can press "+15 min" on a blocked limit. Set to none to make limits strict.'
      >
        <select
          value={s.overridesPerDay}
          onChange={(e) => run(() => api.setOverridesPerDay(Number(e.target.value)))}
          className={SELECT}
        >
          {[0, 1, 2, 3, 5].map((n) => (
            <option key={n} value={n}>
              {n === 0 ? "None (strict)" : `${n} per day`}
            </option>
          ))}
        </select>
      </SettingRow>
    </Card>
  );
}
