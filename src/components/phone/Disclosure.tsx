import type { ReactNode } from "react";
import { ShieldCheck } from "lucide-react";
import { Button } from "../ui";

/** What a phone permission sees and does, shown before Android asks for it. */
export function Disclosure({
  title,
  agree,
  onAgree,
  onCancel,
  children,
}: {
  title: string;
  agree: string;
  onAgree: () => void;
  onCancel: () => void;
  children: ReactNode;
}) {
  return (
    <div className="mt-3 rounded-lg border border-indigo-200 bg-indigo-50 p-3 text-indigo-950 dark:border-indigo-900 dark:bg-indigo-950/50 dark:text-indigo-100">
      <div className="mb-1 flex items-center gap-1.5 font-medium">
        <ShieldCheck size={15} /> {title}
      </div>
      {children}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="primary" onClick={onAgree}>
          {agree}
        </Button>
        <Button onClick={onCancel}>Not now</Button>
      </div>
    </div>
  );
}
