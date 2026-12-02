import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ERROR_FILTERS, errorFilterLabel, errorJournalHref } from "@/lib/telemetry/error-filters";
import type { ErrorFiltersTypes } from "@/lib/telemetry/error-filters";

namespace ErrorFilterMenuTypes {
  export type Props = { filter: ErrorFiltersTypes.Key; filters: ErrorFiltersTypes.Value };
}

export const ErrorFilterMenu = ({ filter, filters }: ErrorFilterMenuTypes.Props) => {
  const { label, options } = ERROR_FILTERS[filter];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="secondary">
          {label} · {errorFilterLabel(filter, filters[filter])}
          <ChevronDown aria-hidden="true" className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        {Object.entries(options).map(([value, name]) => (
          <DropdownMenuItem key={value} asChild>
            <Link href={errorJournalHref({ ...filters, [filter]: value })} aria-current={value === filters[filter] || undefined}>
              {name}{value === filters[filter] && <span aria-hidden="true">✓</span>}
            </Link>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
