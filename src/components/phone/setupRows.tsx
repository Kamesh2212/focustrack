import { useState, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { Button, Card, cx } from "../ui";
import { AppBlockingDetails, XiaomiSteps, type useAppBlocking } from "./appBlocking";
import { SiteBlockingDetails, type useSiteBlocking } from "./siteBlocking";

/** A title, what it is, and its state or control on the right. */
export function SetupRow({ title, desc, children }: { title: string; desc: string; children?: ReactNode }) {
  return (
    <div className="flex min-h-13 items-center gap-3">
      <div className="min-w-0 flex-1">
        <h2 className="text-sm">{title}</h2>
        <p className="mt-0.5 text-xs text-muted">{desc}</p>
      </div>
      {children}
    </div>
  );
}

/** What Android currently says: green when it's allowed or working. */
function State({ ok, children }: { ok: boolean; children: ReactNode }) {
  return (
    <span
      className={cx("whitespace-nowrap rounded-full px-2.5 py-1.5 text-xs", ok ? "bg-ok-soft text-ok-ink" : "bg-sunken text-muted")}
    >
      {children}
    </span>
  );
}

/** A full-width button, tall enough for a finger. */
export function Wide({ children, ...button }: Parameters<typeof Button>[0]) {
  return (
    <div className="[&>button]:h-12 [&>button]:w-full">
      <Button {...button}>{children}</Button>
    </div>
  );
}

const note = "text-xs text-muted";

export function ScreenTimeRow({ granted, onOpen }: { granted: boolean | null; onOpen: () => void }) {
  return (
    <Card className="space-y-3 !p-4">
      <SetupRow title="1 · Screen time" desc="Usage access: which app is open and for how long. Never what you do in it.">
        {granted !== null && <State ok={granted}>{granted ? "Granted" : "Off"}</State>}
      </SetupRow>
      <p className={note}>Needed for totals, limits and goals.</p>
      {granted === false && (
        <Wide variant="primary" onClick={onOpen}>
          Turn on
        </Wide>
      )}
    </Card>
  );
}

export function AppBlockingRow({ b }: { b: ReturnType<typeof useAppBlocking> }) {
  const { on, stopped, asking, open, ask } = b;
  return (
    <Card className="!p-4 text-sm [&_button]:min-h-11">
      <div className="space-y-3">
        <SetupRow title="2 · App blocking" desc="Accessibility service: sees only the name of the app in front.">
          {on !== null && <State ok={on && !stopped}>{stopped ? "Stopped" : on ? "On" : "Off"}</State>}
        </SetupRow>
        <p className={note}>Never blocked: Phone, emergency calls, Settings, home screen, keyboard.</p>
        {!asking &&
          (on ? (
            <Wide onClick={open}>Manage</Wide>
          ) : (
            <Wide variant="primary" onClick={ask}>
              Read what it sees, then turn on
            </Wide>
          ))}
      </div>
      {/* The Xiaomi steps have a row of their own on this page. */}
      <AppBlockingDetails b={b} xiaomiTips={false} />
    </Card>
  );
}

export function SiteBlockingRow({ v }: { v: ReturnType<typeof useSiteBlocking> }) {
  const { s, asking, set, ask } = v;
  return (
    <Card className="!p-4 text-sm [&_button]:min-h-11">
      <div className="space-y-3">
        <SetupRow title="3 · Website blocking" desc="A VPN that stays on this phone and only answers site lookups.">
          {s && <State ok={s.enabled && s.running}>{s.enabled ? (s.running ? "On" : "Starting…") : "Off"}</State>}
        </SetupRow>
        {!asking && <Wide onClick={s?.enabled ? () => set(false) : ask}>{s?.enabled ? "Turn off" : "Turn on"}</Wide>}
      </div>
      <SiteBlockingDetails v={v} />
    </Card>
  );
}

/** Phones that kill background apps: the steps open under the row. */
export function KeepAliveRow() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="block w-full text-left">
        <SetupRow title="Keep it alive (Xiaomi and similar)" desc="Autostart on, Battery saver: No restrictions.">
          <ChevronRight size={18} className={cx("shrink-0 text-muted", open && "rotate-90")} aria-hidden />
        </SetupRow>
      </button>
      {open && (
        <div className="text-xs text-muted [&_button]:min-h-11">
          <XiaomiSteps />
        </div>
      )}
    </>
  );
}
