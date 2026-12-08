import { api } from "../../lib/api";
import { Toggle } from "../ui";
import { SettingRow, SELECT, type CardProps } from "./shared";

const IDLE_OPTIONS = [60, 120, 180, 300, 600, 900, 1800];

/** What is tracked, when it counts as idle, and start-up. Windows only. */
export function TrackingRows({ s, run }: CardProps) {
  return (
    <>
      <SettingRow
        title="Track my computer usage"
        desc="When paused, only apps and sites with a limit keep counting, and they still block at the limit. Also in the tray menu."
        keywords="pause tracking"
      >
        <Toggle label="Track my computer usage" checked={!s.paused} onChange={(on) => run(() => api.setPaused(!on))} />
      </SettingRow>
      <SettingRow title="Idle after" desc="No keyboard or mouse for this long counts as idle." keywords="away inactive">
        <select
          aria-label="Idle after"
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
      <SettingRow
        title="Start with Windows"
        desc="Opens in the tray when you sign in, so no time is missed."
        keywords="autostart startup launch"
      >
        <Toggle label="Start with Windows" checked={s.autostart} onChange={(on) => run(() => api.setAutostart(on))} />
      </SettingRow>
    </>
  );
}
