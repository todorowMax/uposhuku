"use client";

import { List } from "lucide-react";
import { Button } from "@/components/ui/button";
import { usePerformerSnapshot } from "@/lib/map/performers";
import { setSpecialistSearchInput } from "@/lib/map/request-tags";
import { pluralUk } from "@/lib/map/short-card";
import { openSpecialistList, specialistListStore, useCanOpenSpecialistList } from "@/lib/map/specialist-list";
import { useSpecialistResults } from "@/lib/map/use-specialist-results";
import { useStore } from "@/lib/store";
import { markExplicitSearch } from "@/lib/telemetry/first-visit";

export namespace SpecialistListButtonTypes {
  export type Props = { tags: readonly string[]; hasDescription: boolean; expanded: boolean };
}

const SHOW_SPECIALISTS = ["спеціаліста", "спеціалістів", "спеціалістів"] as const;

export const SpecialistListButton = ({ tags, hasDescription, expanded }: SpecialistListButtonTypes.Props) => {
  const canOpen = useCanOpenSpecialistList();
  const list = useStore(specialistListStore);
  const { hasResult } = usePerformerSnapshot();
  const result = useSpecialistResults();
  if (!canOpen) return null;
  const count = result.ids.length;
  const detailed = expanded && hasDescription;
  const label = detailed && hasResult && count > 0
    ? `Показати ${pluralUk(count, SHOW_SPECIALISTS)}`
    : hasResult ? `Список · ${count}` : "Список";
  return (
    <Button
      variant={detailed ? "offer" : "bare"}
      className={detailed ? "pointer-events-auto gap-2" : "filter-chip filter-all pointer-events-auto"}
      aria-haspopup="dialog"
      aria-label={expanded ? undefined : label}
      aria-expanded={list.status === "open"}
      onClick={(event) => {
        markExplicitSearch();
        setSpecialistSearchInput(tags, hasDescription);
        openSpecialistList(event.currentTarget);
      }}
    >
      <List aria-hidden className="size-4 shrink-0" />
      {expanded ? label : "Список"}
    </Button>
  );
};
