"use client";

// components/placement/use-placement-flow.ts
//
// Логіка «Стати на карту»: вибір рівня, ціна доплати, оплата через monobank, історія платежів. Перенесено з
// компонента без змін поведінки; розмітка в `placement-panel.tsx` і `parts/`.

import { useEffect, useMemo, useRef, useState } from "react";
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

const validOfferVersion = (value: string | undefined) =>
  value && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) ? value : undefined;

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
  const [acceptedOfferVersion, setAcceptedOfferVersion] = useState<string | null>(null);
  const [offerChanged, setOfferChanged] = useState(false);
  const [overview, setOverview] = useState<PlacementOverview | null>();
  const paymentAttempt = useRef<symbol | null>(null);
  const offerVersion = validOfferVersion(overview?.offerVersion);
  const agreed = !!offerVersion && offerVersion === acceptedOfferVersion;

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
      paymentAttempt.current = null;
      setStep("checkout");
      setAcceptedOfferVersion(null);
      setOverview(undefined);
      void loadPlacementOverview().then((latest) => {
        setOverview(latest);
        if (latest && offerVersion && latest.offerVersion !== offerVersion) setOfferChanged(true);
      });
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, [offerVersion]);

  const setAgreed = (value: boolean) => {
    setAcceptedOfferVersion(value ? offerVersion ?? null : null);
    if (value) setOfferChanged(false);
  };

  const reloadChangedOffer = async (attempt: symbol) => {
    setAcceptedOfferVersion(null);
    setOfferChanged(true);
    const latest = await loadPlacementOverview();
    if (paymentAttempt.current !== attempt) return;
    setOverview(latest);
    setStep("checkout");
  };

  const pay = async () => {
    if (!acceptedOfferVersion || !agreed || overview?.pendingInvoice || paymentAttempt.current) return;
    const attempt = Symbol();
    paymentAttempt.current = attempt;
    setStep("processing");
    setError(null);
    try {
      const latest = await loadPlacementOverview();
      if (paymentAttempt.current !== attempt) return;
      setOverview(latest);
      if (latest && latest.offerVersion !== acceptedOfferVersion) {
        setAcceptedOfferVersion(null);
        setOfferChanged(true);
        setStep("checkout");
        return;
      }
      if (!latest || latest.pendingInvoice) {
        setStep("checkout");
        return;
      }
      const { pageUrl } = await startPlacementPayment(amount, acceptedOfferVersion);
      if (paymentAttempt.current === attempt) window.location.assign(pageUrl);
    } catch (reason) {
      if (paymentAttempt.current !== attempt) return;
      if (reason instanceof ApiError && reason.code === "placement_offer_changed") {
        await reloadChangedOffer(attempt);
        return;
      }
      setError(reason instanceof ApiError ? reason.message : "Не вдалося створити рахунок.");
      setStep("failed");
    } finally {
      if (paymentAttempt.current === attempt) paymentAttempt.current = null;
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

  return {
    placement, overview, retryOverview, others, current, selected, select, step, setStep, error,
    history, setHistory, agreed, setAgreed, offerVersion, offerChanged, needed, amount, tierAfter, pay,
  };
};

export type PlacementFlow = ReturnType<typeof usePlacementFlow>;
