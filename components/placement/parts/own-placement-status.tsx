"use client";

import { Button } from "@/components/ui/button";
import type { PlacementTier } from "@/lib/map/types";
import { placementStore } from "@/lib/placement/client";
import { useStore } from "@/lib/store";
import { CurrentPlacement } from "./current-placement";

export const OwnPlacementStatus = ({ published, fallbackTier = 1, onOpen, disabled }: {
  published: boolean;
  fallbackTier?: PlacementTier;
  onOpen?: () => void;
  disabled?: boolean;
}) => {
  const placement = useStore(placementStore);
  const tier = published ? placement?.tier ?? fallbackTier : 1;
  return (
    <div className="grid gap-2">
      <CurrentPlacement tier={tier} total={placement?.total} />
      {onOpen && (
        <Button type="button" className="w-full" onClick={onOpen} disabled={disabled}>
          {tier >= 6 ? "Ваше розміщення" : tier >= 2 ? "Підвищити рівень" : "Стати на карту"}
        </Button>
      )}
    </div>
  );
};
