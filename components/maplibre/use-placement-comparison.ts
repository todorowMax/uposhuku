"use client";

import { sessionStore } from "@/lib/auth/client";
import { usePerformers } from "@/lib/map/performers";
import type { Performer } from "@/lib/map/types";
import { comparisonTopUp } from "@/lib/placement/amount";
import { placementComparisonStore, placementOpenStore, placementStore } from "@/lib/placement/client";
import { useStore } from "@/lib/store";
import { openAfterLayers } from "@/lib/ui/use-layer-history";

export const usePlacementComparison = (performer: Performer, onClose?: () => void) => {
  const session = useStore(sessionStore);
  const own = useStore(placementStore);
  const mine = usePerformers().find((person) => person.mine);
  const target = { total: performer.placementTotal ?? 0, tier: performer.tier };
  const open = () => {
    onClose?.();
    openAfterLayers(() => {
      placementComparisonStore.set(target);
      placementOpenStore.set(true);
    });
  };
  const note = (message: string) => ({ message, action: null, open });
  if (performer.mine) return note("Це ваш профіль.");
  if (session.status !== "user") return note("Увійдіть, щоб побачити суму доплати.");
  if (!own) return note("Суму можна перевірити у вікні розміщення.");
  if (own.tier > target.tier || (own.tier === target.tier && (own.total > target.total ||
    (own.total === target.total && (mine?.mapPriority ?? 0) > (performer.mapPriority ?? 0))))) {
    return note("Ваш профіль уже вище.");
  }
  const amount = comparisonTopUp(target, { current: own.tier, total: own.total, prices: own.prices });
  if (!amount) return note("Щоб піднятися вище, знадобиться кілька платежів.");
  return {
    message: `У вас ${own.total} ₴. Щоб піднятися вище, потрібно ${own.total ? "доплатити" : "сплатити"} ${amount} ₴.`,
    action: "Піднятися вище",
    open,
  };
};
