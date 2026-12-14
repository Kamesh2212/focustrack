import { useId, useState } from "react";
import { X } from "lucide-react";
import { api } from "../../lib/api";
import { useLoad } from "../../lib/hooks";
import { usePhoneLayout } from "../../lib/nav";
import type { EndEarly, Profile } from "../../lib/types";
import { Button, ConfirmButton, ErrorNote, FIELD, FormSection, OptionCard, Segmented, Toggle, cx } from "../ui";
import { ALL_CATEGORIES, addProfileItem, profileError, toggleCategory } from "./profile";

const END_EARLY: { value: EndEarly; title: string; desc?: string }[] = [
  { value: "allow", title: "Any time" },
  { value: "confirm", title: "Type “I want to stop”" },
  { value: "strict", title: "Ask, wait a minute, then type it", desc: "The strictest. Good for Deep Focus." },
];

/** Adds or edits a blocking profile. A form without a frame or title: the caller puts it in a Dialog. */
export function ProfileEditor({ initial, onDone, onCancel }: { initial: Profile; onDone: () => void; onCancel: () => void }) {
  const [p, setP] = useState<Profile>(initial);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const ids = useId();
  const phone = usePhoneLayout();
  const installed = useLoad(() => api.installedApps(), []);
  const apps = installed.data ?? [];
  const exes = apps.map((a) => a.exeName.toLowerCase());
  const appName = (exe: string) => apps.find((a) => a.exeName.toLowerCase() === exe)?.name ?? exe;
  const allowOnly = p.mode === "allow_only";

  const run = async (action: () => Promise<unknown>) => {
    setError(null);
    try {
      await action();
      onDone();
    } catch (e) {
      setError(String(e));
    }
  };
  const save = () => {
    const problem = profileError(p);
    if (problem) return setError(problem);
    void run(() => api.saveProfile({ ...p, name: p.name.trim() }));
  };
  const add = () => {
    setP(addProfileItem(p, text, exes));
    setText("");
  };
  const ending = END_EARLY.find((o) => o.value === p.endEarly) ?? END_EARLY[0];
  const items = [
    ...p.apps.map((x) => ({ label: appName(x), type: "App", remove: () => setP({ ...p, apps: p.apps.filter((a) => a !== x) }), key: `app:${x}` })),
    ...p.sites.map((x) => ({ label: x, type: "Site", remove: () => setP({ ...p, sites: p.sites.filter((s) => s !== x) }), key: `site:${x}` })),
  ];

  const addField = (
    <>
      <input
        list={`${ids}-apps`}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            add();
          }
        }}
        placeholder="Add discord.exe, tiktok.com…"
        aria-label="Add an app or website"
        className={cx(
          "text-sm text-ink placeholder:text-muted",
          phone ? cx(FIELD, "min-h-12 min-w-0 flex-1") : "h-[30px] min-w-[160px] flex-1 bg-transparent px-1.5 outline-none",
        )}
      />
      <datalist id={`${ids}-apps`}>
        {apps.map((a) => (
          <option key={a.exeName} value={a.exeName.toLowerCase()}>
            {a.name}
          </option>
        ))}
      </datalist>
    </>
  );

  return (
    <div className={cx("@container flex min-w-0 flex-col text-sm", phone ? "gap-3" : "gap-[22px]")}>
      {!phone && <ErrorNote error={error} />}
      <FormSection label="Name">
        <input
          value={p.name}
          maxLength={60}
          required
          onChange={(e) => setP({ ...p, name: e.target.value })}
          placeholder="e.g. Study Mode"
          className={cx(FIELD, "w-full", phone && "min-h-12")}
          aria-label="Name"
        />
      </FormSection>

      <FormSection label="How it works">
        {phone ? (
          <>
            <Segmented<Profile["mode"]>
              touch
              label="How it works"
              value={p.mode}
              onChange={(mode) => setP({ ...p, mode })}
              options={[
                { value: "block", label: "Block these" },
                { value: "allow_only", label: "Allow only these" },
              ]}
            />
            <p className="mt-2 text-xs text-muted">{allowOnly ? "Everything else is blocked" : "Everything else stays open"}</p>
          </>
        ) : (
          <div role="radiogroup" aria-label="How it works" className="grid grid-cols-1 gap-2 @md:grid-cols-2">
            <OptionCard name={`${ids}-mode`} checked={!allowOnly} onChange={() => setP({ ...p, mode: "block" })} title="Block these">
              Everything else stays open
            </OptionCard>
            <OptionCard name={`${ids}-mode`} checked={allowOnly} onChange={() => setP({ ...p, mode: "allow_only" })} title="Allow only these">
              Everything else is blocked
            </OptionCard>
          </div>
        )}
      </FormSection>

      <FormSection card={phone} label="Categories">
        <div role="group" aria-label="Categories" className="flex flex-wrap gap-1.5">
          {ALL_CATEGORIES.map((c) => {
            const on = p.categories.includes(c);
            return (
              <button
                key={c}
                type="button"
                aria-pressed={on}
                onClick={() => setP(toggleCategory(p, c))}
                className={cx(
                  "rounded-full border px-3.5 text-[13px] transition-colors",
                  phone ? "h-11" : "h-[34px]",
                  !on && "border-line-strong text-muted hover:text-ink",
                  on && !allowOnly && "border-distraction bg-distraction-soft text-distraction-ink",
                  on && allowOnly && "border-ok bg-ok-soft text-ok-ink",
                )}
              >
                {c}
              </button>
            );
          })}
        </div>
      </FormSection>

      <FormSection card={phone} label="Apps and websites">
        {phone ? (
          <>
            {items.length > 0 && (
              <ul className="mb-2">
                {items.map((i) => (
                  <li key={i.key} className="flex min-h-[52px] items-center gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="break-all">{i.label}</p>
                      <p className="text-xs text-muted">{i.type}</p>
                    </div>
                    <button
                      type="button"
                      onClick={i.remove}
                      aria-label={`Remove ${i.label}`}
                      className="grid h-11 w-11 shrink-0 place-items-center rounded-[14px] border border-line-strong text-muted"
                    >
                      <X size={20} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex gap-2">
              {addField}
              <Button size="touch" onClick={add} disabled={!text.trim()}>
                Add
              </Button>
            </div>
          </>
        ) : (
          <div className="flex min-w-0 flex-wrap gap-1.5 rounded-[14px] border border-line-strong bg-sunken p-2.5">
            {items.map((i) => (
              <span key={i.key} className="flex h-[30px] min-w-0 max-w-full items-center gap-1.5 rounded-full bg-line pl-3 pr-1.5 text-[13px]">
                <span className="truncate">{i.label}</span>
                <button
                  type="button"
                  onClick={i.remove}
                  aria-label={`Remove ${i.label}`}
                  className="grid h-[22px] w-[22px] shrink-0 place-items-center rounded-full text-muted hover:bg-line-strong hover:text-ink"
                >
                  <X size={12} />
                </button>
              </span>
            ))}
            {addField}
          </div>
        )}
      </FormSection>

      <FormSection card={phone} label="Ending a session early">
        {phone ? (
          <>
            <Segmented<EndEarly>
              touch
              label="Ending a session early"
              value={p.endEarly}
              onChange={(endEarly) => setP({ ...p, endEarly })}
              options={END_EARLY.map((o) => ({ value: o.value, label: o.title }))}
            />
            {ending.desc && <p className="mt-2 text-xs text-muted">{ending.desc}</p>}
          </>
        ) : (
          <div role="radiogroup" aria-label="Ending a session early" className="flex flex-col gap-2">
            {END_EARLY.map((o) => (
              <OptionCard key={o.value} name={`${ids}-end`} checked={p.endEarly === o.value} onChange={() => setP({ ...p, endEarly: o.value })} title={o.title}>
                {o.desc}
              </OptionCard>
            ))}
          </div>
        )}
      </FormSection>

      <div className={cx("flex items-center gap-3", phone && "min-h-[52px] rounded-3xl bg-surface p-4")}>
        <span className="flex-1">Open blocked items during breaks</span>
        <Toggle touch={phone} label="Open blocked items during breaks" checked={p.unblockOnBreaks} onChange={(v) => setP({ ...p, unblockOnBreaks: v })} />
      </div>

      {/* Phones: the error sits by Save, which is where the person is looking. */}
      {phone && <ErrorNote error={error} />}
      <div className={cx("flex gap-2", phone ? "flex-col" : "flex-wrap items-center")}>
        <Button size={phone ? "touch" : "md"} variant="primary" onClick={save}>
          Save profile
        </Button>
        <Button size={phone ? "touch" : "md"} onClick={onCancel}>
          Cancel
        </Button>
        {p.id !== null && !p.builtin && (
          <div className={phone ? "flex flex-col" : "ml-auto"}>
            <ConfirmButton
              size={phone ? "touch" : undefined}
              label="Delete…"
              confirmLabel="Delete profile"
              tone="danger"
              onConfirm={() => void run(() => api.deleteProfile(p.id!))}
            />
          </div>
        )}
      </div>
    </div>
  );
}
