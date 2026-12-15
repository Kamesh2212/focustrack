import { useState } from "react";
import { Plus } from "lucide-react";
import { api } from "../../lib/api";
import { isPhone, usePlatform } from "../../lib/platform";
import { usePhoneLayout } from "../../lib/nav";
import { useBackToClose, useLoad } from "../../lib/hooks";
import type { LimitStatus } from "../../lib/types";
import { Button, Card, Dialog, Empty, ErrorNote } from "../ui";
import { LimitEditor } from "../limits/LimitEditor";
import { LimitRow } from "../limits/LimitRow";
import { draftFrom, emptyDraft, type Draft } from "../limits/limit";

/** The card's header actions: the day's +15 min extensions and Add limit. */
export function LimitsActions({ perDay, onAdd }: { perDay: number | null; onAdd: () => void }) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {perDay !== null && <span className="text-xs text-muted">+15 min extensions: {perDay} a day</span>}
      <Button onClick={onAdd}>
        <Plus size={15} /> Add limit
      </Button>
    </div>
  );
}

/** Usage limits (was the Limits page): the list, its editor in a dialog, and how blocking works here. */
export function LimitsCard() {
  const { data, error, reload } = useLoad(() => api.limits(), [], 15000);
  const settings = useLoad(() => api.settings(), []);
  const [actionError, setActionError] = useState<string | null>(null);
  const [editor, setEditor] = useState<{ draft: Draft; key: number } | null>(null);
  const limits = data ?? [];

  const phone = isPhone(usePlatform());
  const layout = usePhoneLayout();
  // Phones: Back closes the editor, not the page.
  const back = useBackToClose(() => setEditor(null));
  const open = (draft: Draft) => {
    if (layout) back.show();
    setEditor({ draft, key: Date.now() });
  };
  const close = () => (layout ? back.back() : setEditor(null));
  // Phones can't see websites (only block them): apps first.
  const openNew = () => open(emptyDraft(phone ? "app" : "website"));
  const openEdit = (l: LimitStatus) => open(draftFrom(l));

  return (
    <Card
      compact={layout}
      title={layout ? "Limits" : "Usage limits"}
      // Phones: the extensions setting is under This phone, and Add limit sits below the list.
      action={!layout && <LimitsActions perDay={settings.data?.overridesPerDay ?? null} onAdd={openNew} />}
      className="@container"
    >
      <ErrorNote error={error ?? actionError} />
      {limits.length === 0 ? (
        <Empty>No limits yet. Add one for an app or website you&apos;d like to spend less time on.</Empty>
      ) : (
        <ul className="divide-y divide-line">
          {limits.map((l) => (
            <LimitRow
              key={l.id}
              l={l}
              onEdit={() => openEdit(l)}
              onChange={() => {
                setActionError(null);
                reload();
              }}
              onError={setActionError}
            />
          ))}
        </ul>
      )}
      <p className="mt-3 text-xs text-muted">
        {phone
          ? "A blocked app shows FocusTrack's block screen and goes to the home screen; websites are blocked by Website blocking on this phone. The phone app, emergency calls and Settings are never blocked."
          : "Blocked apps are asked to close first (so you can save), then closed if they're still open; they're closed again if reopened. Websites are blocked by the FocusTrack browser extension. Windows tools, File Explorer and Task Manager are never blocked."}
      </p>
      {layout && (
        <div className="mt-3 flex flex-col">
          <Button size="touch" onClick={openNew}>
            <Plus size={15} /> Add limit
          </Button>
        </div>
      )}
      {editor && (
        <Dialog title={editor.draft.targetId === null ? "New limit" : "Edit limit"} full onClose={close}>
          <LimitEditor
            key={editor.key}
            initial={editor.draft}
            existing={limits}
            onCancel={close}
            onDone={() => {
              close();
              reload();
            }}
          />
        </Dialog>
      )}
    </Card>
  );
}
