import { useState } from "react";
import { ChevronRight, Plus } from "lucide-react";
import { api } from "../../lib/api";
import { useBackToClose, useLoad } from "../../lib/hooks";
import { usePhoneLayout } from "../../lib/nav";
import type { EndEarly, Profile } from "../../lib/types";
import { Button, Card, Dialog, ErrorNote, cx } from "../ui";
import { ProfileEditor } from "../session/ProfileEditor";
import { newProfile } from "../session/profile";

const ENDING: Record<EndEarly, { text: string; className: string }> = {
  allow: { text: "Can end any time", className: "text-muted" },
  confirm: { text: "Ending early: type a phrase", className: "text-focus-ink" },
  strict: { text: "Ending early: request, 1 min wait, phrase", className: "text-distraction-ink" },
};

/** One profile as a tile: what it blocks and how hard it is to end early. */
export function ProfileTile({ p, onOpen }: { p: Profile; onOpen: () => void }) {
  const what = [...p.categories, ...p.apps, ...p.sites].join(", ");
  const ending = ENDING[p.endEarly];
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex min-w-0 flex-col items-start gap-2 rounded-2xl border border-line bg-sunken p-4 text-left text-ink transition-colors hover:border-line-strong"
    >
      <span className="flex w-full min-w-0 items-center gap-3">
        <span className="min-w-0 flex-1 truncate font-semibold">{p.name}</span>
        <span className="whitespace-nowrap rounded-full bg-line px-2 py-0.5 text-[11px] text-muted">
          {p.mode === "allow_only" ? "Allow only" : "Blocks"}
        </span>
      </span>
      <span className="line-clamp-2 text-xs leading-normal text-muted">{what || "Nothing yet"}</span>
      <span className={cx("text-xs", ending.className)}>{ending.text}</span>
    </button>
  );
}

/** Phones: one profile as a row. */
export function ProfileLine({ p, onOpen }: { p: Profile; onOpen: () => void }) {
  const what = [...p.categories, ...p.apps, ...p.sites].join(", ");
  const ending = ENDING[p.endEarly];
  return (
    <button type="button" onClick={onOpen} className="flex min-h-[52px] w-full items-center gap-3 py-2.5 text-left">
      <span className="min-w-0 flex-1">
        <span className="block break-words text-sm">{p.name}</span>
        <span className="line-clamp-2 break-words text-xs text-muted">
          {p.mode === "allow_only" ? "Allow only" : "Blocks"}: {what || "Nothing yet"}
        </span>
        <span className={cx("block text-xs", ending.className)}>{ending.text}</span>
      </span>
      <ChevronRight size={18} aria-hidden className="shrink-0 text-muted" />
    </button>
  );
}

/** The profile editor in a dialog, titled with the profile's name, or "New profile". */
export function ProfileDialog({ profile, onClose, onDone }: { profile: Profile; onClose: () => void; onDone: () => void }) {
  return (
    <Dialog title={profile.id === null ? "New profile" : profile.name} full onClose={onClose}>
      <ProfileEditor initial={profile} onCancel={onClose} onDone={onDone} />
    </Dialog>
  );
}

/** Blocking profiles: tiles that open the editor. */
export function ProfileTiles() {
  const { data, error, reload } = useLoad(() => api.profiles(), []);
  const [edit, setEdit] = useState<{ profile: Profile; key: number } | null>(null);
  const phone = usePhoneLayout();
  // Phones: Back closes the editor, not the page.
  const back = useBackToClose(() => setEdit(null));
  const open = (profile: Profile) => {
    if (phone) back.show();
    setEdit({ profile, key: Date.now() });
  };
  const close = () => (phone ? back.back() : setEdit(null));
  const add = (
    <Button size={phone ? "touch" : undefined} onClick={() => open(newProfile())}>
      <Plus size={15} /> New profile
    </Button>
  );

  return (
    <Card compact={phone} title="Blocking profiles" action={!phone && add}>
      <ErrorNote error={error} />
      {phone ? (
        <div className="flex flex-col">
          {data?.map((p) => <ProfileLine key={p.id!} p={p} onOpen={() => open(p)} />)}
          {add}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {data?.map((p) => <ProfileTile key={p.id!} p={p} onOpen={() => open(p)} />)}
        </div>
      )}
      {edit && (
        <ProfileDialog
          key={edit.key}
          profile={edit.profile}
          onClose={close}
          onDone={() => {
            close();
            reload();
          }}
        />
      )}
    </Card>
  );
}
