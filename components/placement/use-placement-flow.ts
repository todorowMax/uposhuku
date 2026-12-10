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
import { effectivePlacementTier, MAX_PAYMENT, MIN_PAYMENT, placementTopUp, SLIDER_MAX, TIER_FLOOR, tierFor, type PaidTier } from "@/lib/placement/pricing";
import type { PlacementOverview } from "@/lib/placement/types";
import { useStore } from "@/lib/store";
import { EVENTS, track } from "@/lib/telemetry/track";

export namespace PlacementFlowTypes {
  export type Step = "choose" | "checkout" | "processing" | "failed";
}

const validOfferVersion = (value: string | undefined) =>
  value && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) ? value : undefined;

/** Плитки-діапазони: «Старт» тримає ціни 2–3, «Професійний» 4–5, «Топ» 6. */
const BANDS = [2, 4, 6] as const;
const NEXT_BAND: Record<number, PaidTier | undefined> = { 2: 4, 4: 6 };

/** Рівень, якого сума досягає: доплата вище за ціну рівня дозволена, нижче за актуальну ціну ні. */
const changedQuote = (tier: PaidTier | undefined, amount: number, fresh: PlacementOverview["placement"]) =>
  tier !== undefined && (tier <= fresh.tier || amount < placementTopUp(tier, fresh.total, fresh.prices));

export const usePlacementFlow = () => {
  const placement = useStore(placementStore);
  const performers = usePerformers();
  const total = placement?.total ?? 0;
  const prices = placement?.prices ?? TIER_FLOOR;
  const current = placement?.tier ?? tierFor(total, prices);
  const [selected, setSelected] = useState<PlacementTier>(6);
  // null: сума дорівнює початку діапазону вибраної плитки; інакше людина задала її повзунком чи вводом.
  const [customAmount, setCustomAmount] = useState<number | null>(null);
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
  const needed = (tier: PlacementTier) => placementTopUp(tier, total, prices);
  const next = NEXT_BAND[selected];
  const range = { min: needed(selected), max: next ? needed(next) : SLIDER_MAX };
  const amount = customAmount ?? range.min;
  const grantedTier = placement?.grantedTier ?? null;
  const paidAfter = tierFor(total + amount, prices);
  const tierAfter = effectivePlacementTier(paidAfter, grantedTier);
  // Рівень для перевірки ціни на сервері: лише коли сума піднімає видимий рівень.
  const target = paidAfter > current ? (paidAfter as PaidTier) : undefined;
  const canPay = amount >= MIN_PAYMENT && amount <= MAX_PAYMENT;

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

  const resetChangedQuote = () => {
    setAgreed(false);
    setError("Рівень або сума змінилися. Перевірте умови доплати.");
    setStep("choose");
  };

  const handlePaymentError = async (reason: unknown, attempt: symbol) => {
    if (paymentAttempt.current !== attempt) return;
    if (reason instanceof ApiError && reason.code === "placement_offer_changed") {
      await reloadChangedOffer(attempt);
      return;
    }
    // Відповідь міг загубити браузер після того, як банк уже створив рахунок.
    const latest = await loadPlacementOverview();
    if (paymentAttempt.current !== attempt) return;
    if (latest) {
      setOverview(latest);
      if (reason instanceof ApiError && reason.code === "placement_quote_changed") {
        resetChangedQuote();
        return;
      }
    }
    setError(reason instanceof ApiError ? reason.message : "Не вдалося створити рахунок.");
    setStep("failed");
  };

  const pay = async () => {
    if (!canPay || !acceptedOfferVersion || !agreed || overview?.pendingInvoice || paymentAttempt.current) return;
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
      if (changedQuote(target, amount, latest.placement)) {
        resetChangedQuote();
        return;
      }
      const { pageUrl } = await startPlacementPayment(amount, acceptedOfferVersion, target);
      if (paymentAttempt.current === attempt) window.location.assign(pageUrl);
    } catch (reason) {
      await handlePaymentError(reason, attempt);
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
    setCustomAmount(null);
  };

  const clampAmount = (value: number) => Math.min(MAX_PAYMENT, Math.max(MIN_PAYMENT, Math.round(value)));
  const setAmount = (value: number) => setCustomAmount(clampAmount(value));

  // Після відпускання повзунка чи введення сума сама переходить у діапазон свого рівня: дотягнули до краю, і вибір на наступній плитці.
  // Значення передаємо явно: стан після `setAmount` ще не оновився.
  const commitAmount = (value?: number) => {
    const raw = value ?? customAmount;
    if (raw === null) return;
    const chosen = clampAmount(raw);
    const band = [...BANDS].reverse().find((tier) => needed(tier) <= chosen) ?? 2;
    setSelected(band);
    setCustomAmount(chosen === needed(band) ? null : chosen);
  };

  return {
    placement, overview, retryOverview, others, current, selected, select, step, setStep, error,
    history, setHistory, canPay, range, setAmount, commitAmount, agreed, setAgreed, offerVersion, offerChanged, needed, amount, tierAfter, pay,
  };
};

export type PlacementFlow = ReturnType<typeof usePlacementFlow>;
