import { fmtDuration } from "../../lib/format";
import { usePhoneLayout } from "../../lib/nav";
import type { InstalledApp } from "../../lib/types";
import { cx } from "../ui";
import { FIELD, type TargetType } from "./limit";

/** An app or site FocusTrack has seen, with its average use over the last 30 days. */
export interface Known {
  id: number;
  label: string;
  secs: number;
  exe: string;
}

function KnownOption({ o }: { o: Known }) {
  return (
    <option value={`id:${o.id}`}>
      {o.label} {o.secs > 0 ? `· ${fmtDuration(o.secs / 30)}/day avg` : ""}
    </option>
  );
}

/** Which app or website the limit is for. */
export function TargetPicker({
  targetType,
  editing,
  pick,
  onPick,
  available,
  elsewhere,
  moreElsewhere,
  installedOnly,
  lookingForInstalled,
}: {
  targetType: TargetType;
  editing: boolean;
  pick: string;
  onPick: (pick: string) => void;
  available: Known[];
  /** Apps only the user's other devices have, offered apart. */
  elsewhere: Known[];
  /** Whether "All my devices" would add some. */
  moreElsewhere: boolean;
  installedOnly: InstalledApp[];
  lookingForInstalled: boolean;
}) {
  const phone = usePhoneLayout();
  const here = phone ? "this phone" : "this PC";
  return (
    <div>
      <select
        value={pick}
        disabled={editing}
        onChange={(e) => onPick(e.target.value)}
        className={cx(FIELD, "w-full disabled:opacity-70", phone && "min-h-12")}
        aria-label={targetType === "app" ? "App" : "Website"}
      >
        <option value="">Choose…</option>
        {targetType === "app" ? (
          <>
            {available.length > 0 && (
              <optgroup label={`Used on ${here}`}>
                {available.map((o) => (
                  <KnownOption key={o.id} o={o} />
                ))}
              </optgroup>
            )}
            {elsewhere.length > 0 && (
              <optgroup label="On your other devices">
                {elsewhere.map((o) => (
                  <KnownOption key={o.id} o={o} />
                ))}
              </optgroup>
            )}
            {installedOnly.length > 0 && (
              <optgroup label="Installed">
                {installedOnly.map((a) => (
                  <option key={a.exeName} value={`exe:${a.exeName}`}>
                    {a.name}
                  </option>
                ))}
              </optgroup>
            )}
          </>
        ) : (
          available.map((o) => <KnownOption key={o.id} o={o} />)
        )}
      </select>
      {targetType === "app" && (
        <p className="mt-2 text-xs text-muted">
          Apps list what you&apos;ve used on {here} first, then everything installed.
          {moreElsewhere && " Choose “All my devices” to pick one from your other devices."}
          {lookingForInstalled && " Looking for installed applications…"}
        </p>
      )}
      {!editing && targetType === "website" && available.length === 0 && (
        <p className="mt-2 text-xs text-muted">Websites appear here once the browser extension has recorded them.</p>
      )}
    </div>
  );
}
