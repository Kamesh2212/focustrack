import { useState } from "react";
import { Plus } from "lucide-react";
import { api } from "../../lib/api";
import { useLoad } from "../../lib/hooks";
import type { Profile } from "../../lib/types";
import { Button, Card, Dialog } from "../ui";
import { ProfileEditor } from "./ProfileEditor";
import { END_EARLY_TEXT, newProfile } from "./profile";

export function ProfileManager() {
  const { data, reload } = useLoad(() => api.profiles(), []);
  const [edit, setEdit] = useState<{ profile: Profile; key: number } | null>(null);
  const open = (profile: Profile) => setEdit({ profile, key: Date.now() });

  return (
    <Card
      title="Blocking profiles"
      action={
        <Button onClick={() => open(newProfile())}>
          <Plus size={15} /> New profile
        </Button>
      }
    >
      <ul className="divide-y divide-line">
        {data?.map((p) => (
          <li key={p.id!} className="flex items-center gap-3 py-2.5 text-sm">
            <div className="min-w-0 flex-1">
              <div className="font-medium">{p.name}</div>
              <div className="truncate text-xs text-muted">
                {p.mode === "allow_only" ? "Allows only: " : "Blocks: "}
                {[...p.categories, ...p.apps, ...p.sites].join(", ") || "nothing yet"} · {END_EARLY_TEXT[p.endEarly]}
              </div>
            </div>
            <Button onClick={() => open(p)}>Edit</Button>
          </li>
        ))}
      </ul>
      {edit && (
        <Dialog title={edit.profile.id === null ? "New profile" : edit.profile.name} onClose={() => setEdit(null)}>
          <ProfileEditor
            key={edit.key}
            initial={edit.profile}
            onCancel={() => setEdit(null)}
            onDone={() => {
              setEdit(null);
              reload();
            }}
          />
        </Dialog>
      )}
    </Card>
  );
}
