import type { PlacementTier } from "@/lib/map/types";
import { TIER_NAMES } from "@/lib/placement/tiers";

const PRICE = new Intl.NumberFormat("uk-UA");

export const CurrentPlacement = ({ tier, total }: { tier: PlacementTier; total?: number }) => (
  <div className="space-y-1">
    <p className="text-sm font-semibold text-ink">
      {tier >= 2 ? `Ви на карті · рівень ${tier} · ${TIER_NAMES[tier]}` : "Профіль ще не на карті"}
    </p>
    {total !== undefined && <p className="text-xs tabular-nums text-ink-muted">Зараз сплачено {PRICE.format(total)} ₴</p>}
  </div>
);
