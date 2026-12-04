// Таблиця дизайн-системи: тонкі обгортки над нативними елементами з токенами проєкту.
// На телефоні (до sm) рядки стають картками: шапка лишається лише для читалок, комірки йдуть у рядок із переносом.

import type * as React from "react";
import { cn } from "@/lib/utils";

const Table = ({ className, caption, children, ...props }: React.ComponentProps<"table"> & { caption: string }) => (
  <div data-slot="table-scroll" className="w-full overflow-x-auto">
    <table data-slot="table" className={cn("w-full border-collapse text-start text-sm max-sm:block", className)} {...props}>
      <caption className="sr-only">{caption}</caption>
      {children}
    </table>
  </div>
);

const TableHead = ({ className, ...props }: React.ComponentProps<"thead">) => (
  <thead data-slot="table-head" className={cn("border-b border-line text-ink-muted max-sm:sr-only", className)} {...props} />
);

const TableBody = ({ className, ...props }: React.ComponentProps<"tbody">) => <tbody data-slot="table-body" className={cn("max-sm:block", className)} {...props} />;

const TableRow = ({ className, ...props }: React.ComponentProps<"tr">) => (
  <tr data-slot="table-row" className={cn("border-b border-line last:border-b-0 max-sm:mb-2 max-sm:flex max-sm:flex-wrap max-sm:items-center max-sm:gap-x-3 max-sm:rounded-lg max-sm:border max-sm:px-3 max-sm:py-2", className)} {...props} />
);

const TableHeaderCell = ({ className, scope = "col", ...props }: React.ComponentProps<"th">) => (
  <th data-slot="table-header-cell" scope={scope} className={cn("py-2 pe-3 text-start font-semibold wrap-anywhere max-sm:w-full max-sm:pe-0", className)} {...props} />
);

const TableCell = ({ className, ...props }: React.ComponentProps<"td">) => (
  <td data-slot="table-cell" className={cn("py-3 pe-3 align-top wrap-anywhere max-sm:py-1 max-sm:pe-0", className)} {...props} />
);

export { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow };
