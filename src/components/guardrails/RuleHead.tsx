import type { ReactNode } from "react";
import { usePhoneLayout } from "../../lib/nav";
import { Toggle } from "../ui";

/** An automatic rule's first lines: its name and switch, then one muted line on what it does. */
export function RuleHead({ title, checked, onChange, children }: { title: string; checked: boolean; onChange: (on: boolean) => void; children: ReactNode }) {
  const phone = usePhoneLayout();
  return (
    <>
      <div className="flex items-center gap-3">
        <h3 className="flex-1 text-sm font-medium">{title}</h3>
        <Toggle touch={phone} label={title} checked={checked} onChange={onChange} />
      </div>
      <p className="text-xs leading-normal text-muted">{children}</p>
    </>
  );
}
