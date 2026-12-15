import { useEffect, useState } from "react";
import { ShieldAlert, X } from "lucide-react";
import { api } from "../lib/api";
import { clock } from "../lib/format";
import { logged } from "../lib/logged";
import { openPage, usePhoneLayout } from "../lib/nav";
import { latestUnseen } from "../lib/sessions";
import type { FocusEvent } from "../lib/types";
import { Banner, Button } from "./ui";
import { readLocal, writeLocal } from "./Updates";

export const SEEN_KEY = "ft-interruption-seen";

/** Remembers the event as seen, so the notice doesn't come back for it, and hides it. */
export function dismissInterruption(e: FocusEvent, hide: () => void) {
  writeLocal(SEEN_KEY, e.at);
  hide();
}

export function InterruptionView({ event, onShow, onDismiss }: { event: FocusEvent; onShow: () => void; onDismiss: () => void }) {
  const phone = usePhoneLayout();
  const title = `${event.label} was interrupted`;
  const detail = `FocusTrack was ${event.kind === "quit" ? "quit" : "closed"} at ${clock(event.at)}. It's listed under Sessions.`;
  const show = (
    <Button size={phone ? "touch" : "sm"} onClick={onShow}>
      Show sessions
    </Button>
  );
  if (phone)
    return (
      <div role="status">
        <Banner icon={ShieldAlert} tone="distraction">
          <div className="min-w-0 flex-1">
            <div className="font-semibold">{title}</div>
            <div className="text-xs opacity-80">{detail}</div>
          </div>
          <div className="flex w-full justify-end gap-2.5">
            <Button size="touch" onClick={onDismiss}>
              Dismiss
            </Button>
            {show}
          </div>
        </Banner>
      </div>
    );
  return (
    <div role="status" className="mb-4 flex items-start gap-3 rounded-[18px] border border-line bg-surface p-4">
      <div className="min-w-0 flex-1 break-words">
        <p className="text-[13px] font-semibold">{title}</p>
        <p className="mt-1 text-xs leading-[1.45] text-muted">{detail}</p>
        <div className="mt-3">{show}</div>
      </div>
      <button
        type="button"
        aria-label="Dismiss"
        onClick={onDismiss}
        className="grid size-8 shrink-0 place-items-center rounded-lg text-muted hover:bg-sunken hover:text-ink"
      >
        <X size={16} aria-hidden />
      </button>
    </div>
  );
}

/** After a session was cut short by quitting or closing FocusTrack: a one-time notice on the next start. */
export function InterruptionNotice() {
  const [event, setEvent] = useState<FocusEvent | null>(null);

  useEffect(() => {
    let live = true;
    api
      .focusEvents()
      .then((events) => live && setEvent(latestUnseen(events, readLocal(SEEN_KEY), Date.now())))
      .catch(logged("Interruption: events"));
    return () => {
      live = false;
    };
  }, []);

  if (!event) return null;
  const hide = () => setEvent(null);
  return (
    <InterruptionView
      event={event}
      onShow={() => {
        dismissInterruption(event, hide);
        openPage("focus");
      }}
      onDismiss={() => dismissInterruption(event, hide)}
    />
  );
}
