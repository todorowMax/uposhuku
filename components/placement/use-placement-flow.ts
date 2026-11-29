"use client";

// components/placement/use-placement-flow.ts
//
// Логіка «Стати на карту»: вибір рівня, ціна доплати, оплата через monobank, історія платежів. Перенесено з
// компонента без змін поведінки; розмітка в `placement-panel.tsx` і `parts/`.

import { useEffect, useMemo, useState } from "react";
import { ApiError } from "@/lib/auth/client";
import { usePerformers } from "@/lib/map/performers";
import type { PlacementTier } from "@/lib/map/types";
import { loadPlacementOverview, placementStore, startPlacementPayment } from "@/lib/placement/client";
import { MAX_PAYMENT, MIN_PAYMENT, TIER_FLOOR, tierFor } from "@/lib/placement/pricing";
import type { PlacementOverview } from "@/lib/placement/types";
import { useStore } from "@/lib/store";
import { EVENTS, track } from "@/lib/telemetry/track";

export namespace PlacementFlowTypes {
  export type Step = "choose" | "checkout" | "processing" | "failed";
}

export const usePlacementFlow = () => {
  const placement = useStore(placementStore);
  const performers = usePerformers();
  const total = placement?.total ?? 0;
  const prices = placement?.prices ?? TIER_FLOOR;
  const current = placement?.tier ?? tierFor(total, prices);
  const [selected, setSelected] = useState<PlacementTier>(6);
  const [step, setStep] = useState<PlacementFlowTypes.Step>("choose");
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [overview, setOverview] = useState<PlacementOverview | null>();

  // Ціни залежать від інших, тож перед вибором беремо свіжі.
  useEffect(() => {
    void loadPlacementOverview().then(setOverview);
    track(EVENTS.placementOpened);
  }, []);

  const others = useMemo(() => performers.filter((person) => !person.mine), [performers]);
  const needed = (tier: PlacementTier) => (tier < 2 ? 0 : Math.min(MAX_PAYMENT, Math.max(MIN_PAYMENT, prices[tier as keyof typeof prices] - total)));
  const amount = needed(selected);
  const tierAfter = tierFor(total + amount, prices);

  // Після повернення зі сторінки банку спершу перевіряємо, чи рахунок уже в обробці.
  useEffect(() => {
    const onShow = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      setStep("checkout");
      setOverview(undefined);
      void loadPlacementOverview().then(setOverview);
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);

  const pay = async () => {
    if (!overview || overview.pendingInvoice || step === "processing") return;
    setStep("processing");
    setError(null);
    const latest = await loadPlacementOverview();
    setOverview(latest);
    if (!latest || latest.pendingInvoice) {
      setStep("checkout");
      return;
    }
    try {
      const { pageUrl } = await startPlacementPayment(amount);
      window.location.assign(pageUrl);
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : "Не вдалося створити рахунок.");
      setStep("failed");
    }
  };

  const retryOverview = () => {
    setOverview(undefined);
    void loadPlacementOverview().then(setOverview);
  };

  const select = (tier: PlacementTier) => {
    track(EVENTS.placementTierSelected, { tier, price: needed(tier) });
    setSelected(tier);
  };

  return { placement, overview, retryOverview, others, current, selected, select, step, setStep, error, history, setHistory, agreed, setAgreed, needed, amount, tierAfter, pay };
};

export type PlacementFlow = ReturnType<typeof usePlacementFlow>;
