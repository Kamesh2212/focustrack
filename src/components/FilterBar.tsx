import type { ReactNode } from "react";

/** One row of dropdown chips under a phone page's tabs; `below` holds what a chip opens, such as custom dates. */
export function FilterBar({ children, below }: { children: ReactNode; below?: ReactNode }) {
  return (
    <div className="flex w-full min-w-0 flex-col gap-1">
      <div role="group" aria-label="Filters" className="flex min-w-0 items-center gap-2">
        {children}
      </div>
      {below}
    </div>
  );
}
