import { useState } from "react";
import { ShieldAlert } from "lucide-react";
import { api } from "../../lib/api";
import { useLoad } from "../../lib/hooks";
import { AppBlockingDetails, type useAppBlocking } from "../phone/appBlocking";
import { SiteBlockingDetails, type useSiteBlocking } from "../phone/siteBlocking";
import { ExtensionsRow } from "../settings/BlockingRows";
import { Button, Card, ErrorNote, Toggle, cx } from "../ui";

type Blocker = ReturnType<typeof useAppBlocking>;

/** A blocker that Android stopped, with the one tap that brings it back. */
export function BlockerWarning({ blocker }: { blocker: Blocker }) {
  const { stopped, st, repairing, repair, open } = blocker;
  if (!stopped) return null;
  return (
    <div role="alert" className="flex items-center gap-3 rounded-2xl bg-distraction-soft px-3.5 py-3 text-[13px] text-ink">
      <ShieldAlert size={18} aria-hidden className="shrink-0 text-distraction-ink" />
      <p className="min-w-0 flex-1">
        App blocking has stopped.{" "}
        {st?.canRepair ? "Android turned it off in the background." : "In Android settings, turn FocusTrack app blocking off, then on."}
      </p>
      <Button size="touch" disabled={repairing} onClick={st?.canRepair ? repair : open}>
        {repairing ? "Restarting…" : "Fix"}
      </Button>
    </div>
  );
}

function Row({ title, sub, children }: { title: string; sub: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-[52px] items-center gap-3">
      <div className="min-w-0 flex-1">
        <p className="text-sm">{title}</p>
        <p className="text-xs text-muted">{sub}</p>
      </div>
      {children}
    </div>
  );
}

/** Phones: the limit extensions setting and what blocks on this phone. */
export function ThisPhoneCard({ blocker, sites }: { blocker: Blocker; sites: ReturnType<typeof useSiteBlocking> }) {
  const settings = useLoad(() => api.settings(), []);
  const [error, setError] = useState<string | null>(null);
  const setPerDay = async (n: number) => {
    setError(null);
    try {
      await api.setOverridesPerDay(n);
      settings.reload();
    } catch (e) {
      setError(String(e));
    }
  };
  return (
    <Card compact title="This phone">
      <ErrorNote error={error ?? settings.error} />
      {settings.data && <ExtensionsRow touch value={settings.data.overridesPerDay} onChange={setPerDay} />}
      {blocker.on !== null && (
        <div className="py-2">
          <Row title="App blocking on this phone" sub="Accessibility service">
            {blocker.on ? (
              <span className={cx("rounded-full px-2.5 py-1 text-xs", blocker.stopped ? "bg-distraction-soft text-distraction-ink" : "bg-ok-soft text-ok-ink")}>
                {blocker.stopped ? "Stopped" : "On"}
              </span>
            ) : (
              !blocker.asking && (
                <Button size="touch" onClick={blocker.ask}>
                  Turn on
                </Button>
              )
            )}
          </Row>
          <AppBlockingDetails b={blocker} xiaomiTips={false} stoppedNote={false} />
        </div>
      )}
      {sites.s && (
        <div className="py-2">
          <Row title="Website blocking on this phone" sub={sites.s.enabled && !sites.s.running ? "Starting…" : "On-phone VPN"}>
            <Toggle touch label="Website blocking on this phone" checked={sites.s.enabled} onChange={(on) => (on ? sites.ask() : sites.set(false))} />
          </Row>
          <SiteBlockingDetails v={sites} />
        </div>
      )}
    </Card>
  );
}
