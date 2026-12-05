import { useState } from "react";
import { Plus, Trash2, X } from "lucide-react";
import { api } from "../../lib/api";
import { useLoad } from "../../lib/hooks";
import type { EndEarly, Profile } from "../../lib/types";
import { Button, Card, ErrorNote, Toggle, cx } from "../ui";
import { ALL_CATEGORIES, END_EARLY_TEXT } from "./profile";

function ListEditor({ label, items, onChange, placeholder, options }: { label: string; items: string[]; onChange: (v: string[]) => void; placeholder: string; options?: { value: string; label: string }[] }) {
  const [v, setV] = useState("");
  const add = () => {
    const x = v.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "");
    if (x && !items.includes(x)) onChange([...items, x]);
    setV("");
  };
  const listId = `opts-${label.replace(/\W/g, "")}`;
  return (
    <div>
      <div className="mb-1 text-xs text-slate-500">{label}</div>
      <div className="mb-2 flex flex-wrap gap-1.5">
        {items.map((x) => (
          <span key={x} className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs dark:bg-slate-800">
            {options?.find((o) => o.value === x)?.label ?? x}
            <button type="button" onClick={() => onChange(items.filter((i) => i !== x))} aria-label={`Remove ${x}`}>
              <X size={11} />
            </button>
          </span>
        ))}
      </div>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <input list={options ? listId : undefined} value={v} onChange={(e) => setV(e.target.value)} placeholder={placeholder} className="min-w-0 flex-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-sm dark:border-slate-700 dark:bg-slate-900" />
        {options && (
          <datalist id={listId}>
            {options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </datalist>
        )}
        <Button onClick={add}>Add</Button>
      </form>
    </div>
  );
}

export function ProfileManager() {
  const { data, reload } = useLoad(() => api.profiles(), []);
  const installed = useLoad(() => api.installedApps(), []);
  const [edit, setEdit] = useState<Profile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const appOptions = (installed.data ?? []).map((a) => ({ value: a.exeName.toLowerCase(), label: a.name }));

  const save = async () => {
    if (!edit) return;
    setError(null);
    try {
      await api.saveProfile(edit);
      setEdit(null);
      reload();
    } catch (e) {
      setError(String(e));
    }
  };

  return (
    <Card
      title="Blocking profiles"
      action={
        !edit && (
          <Button onClick={() => setEdit({ id: null, name: "", mode: "block", categories: ["Gaming", "Entertainment", "Social Media"], apps: [], sites: [], unblockOnBreaks: false, endEarly: "confirm", builtin: false })}>
            <Plus size={15} /> New profile
          </Button>
        )
      }
    >
      <ErrorNote error={error} />
      {edit ? (
        <div className="space-y-4 text-sm">
          <div className="flex flex-wrap gap-3">
            <label className="min-w-[200px] flex-1">
              <span className="mb-1 block text-xs text-slate-500">Name</span>
              <input value={edit.name} maxLength={60} onChange={(e) => setEdit({ ...edit, name: e.target.value })} className="w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 dark:border-slate-700 dark:bg-slate-900" />
            </label>
            <label>
              <span className="mb-1 block text-xs text-slate-500">Rule</span>
              <select value={edit.mode} onChange={(e) => setEdit({ ...edit, mode: e.target.value as Profile["mode"] })} className="rounded-md border border-slate-200 bg-white px-2 py-1.5 dark:border-slate-700 dark:bg-slate-900">
                <option value="block">Block what I choose</option>
                <option value="allow_only">Allow only what I choose</option>
              </select>
            </label>
            <label>
              <span className="mb-1 block text-xs text-slate-500">Ending early</span>
              <select value={edit.endEarly} onChange={(e) => setEdit({ ...edit, endEarly: e.target.value as EndEarly })} className="rounded-md border border-slate-200 bg-white px-2 py-1.5 dark:border-slate-700 dark:bg-slate-900">
                <option value="allow">Allowed any time</option>
                <option value="confirm">Type a confirmation</option>
                <option value="strict">Request, wait 1 minute, confirm</option>
              </select>
            </label>
          </div>
          <div>
            <div className="mb-1.5 text-xs text-slate-500">{edit.mode === "block" ? "Block these categories" : "Allow these categories"}</div>
            <div className="flex flex-wrap gap-1.5">
              {ALL_CATEGORIES.map((c) => {
                const on = edit.categories.includes(c);
                return (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setEdit({ ...edit, categories: on ? edit.categories.filter((x) => x !== c) : [...edit.categories, c] })}
                    className={cx("rounded-full border px-2.5 py-0.5 text-xs", on ? "border-indigo-600 bg-indigo-600 text-white" : "border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300")}
                  >
                    {c}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <ListEditor label={edit.mode === "block" ? "Also block these apps" : "Also allow these apps"} items={edit.apps} onChange={(apps) => setEdit({ ...edit, apps })} placeholder="Start typing an app, e.g. discord.exe" options={appOptions} />
            <ListEditor label={edit.mode === "block" ? "Also block these websites" : "Also allow these websites"} items={edit.sites} onChange={(sites) => setEdit({ ...edit, sites })} placeholder="e.g. reddit.com" />
          </div>
          <label className="flex items-center gap-3">
            <Toggle label="Open blocked items during breaks" checked={edit.unblockOnBreaks} onChange={(v) => setEdit({ ...edit, unblockOnBreaks: v })} />
            Open blocked apps and websites during Pomodoro breaks
          </label>
          <div className="flex gap-2">
            <Button variant="primary" onClick={save}>Save profile</Button>
            <Button onClick={() => setEdit(null)}>Cancel</Button>
          </div>
        </div>
      ) : (
        <ul className="divide-y divide-slate-100 dark:divide-slate-800/60">
          {data?.map((p) => (
            <li key={p.id!} className="flex items-center gap-3 py-2.5 text-sm">
              <div className="min-w-0 flex-1">
                <div className="font-medium">{p.name}</div>
                <div className="truncate text-xs text-slate-500">
                  {p.mode === "allow_only" ? "Allows only: " : "Blocks: "}
                  {[...p.categories, ...p.apps, ...p.sites].join(", ") || "nothing yet"} · {END_EARLY_TEXT[p.endEarly]}
                </div>
              </div>
              <Button onClick={() => setEdit(p)}>Edit</Button>
              {!p.builtin && (
                <button
                  onClick={async () => {
                    await api.deleteProfile(p.id!);
                    reload();
                  }}
                  className="rounded p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950"
                  aria-label={`Delete ${p.name}`}
                >
                  <Trash2 size={15} />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
