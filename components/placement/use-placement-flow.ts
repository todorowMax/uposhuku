"use client";

// components/placement/use-placement-flow.ts
//
// Логіка «Стати на карту»: вибір рівня, ціна доплати, оплата через monobank, історія платежів. Перенесено з
// компонента без змін поведінки; розмітка в `placement-panel.tsx` і `parts/`.

import { useEffect, useMemo, useRef, useState } from "react";
import { ApiError } from "@/lib/auth/client";
import { usePerformers } from "@/lib/map/performers";
import type { PlacementTier } from "@/lib/map/types";
import { loadPlacementOverview, placementComparisonStore, placementStore, startPlacementPayment } from "@/lib/placement/client";
import { bandAfter, bandRange, comparisonTopUp, canPayTopUp, defaultBand, defaultTopUp, normalizeTopUp, type Band } from "@/lib/placement/amount";
import { effectivePlacementTier, MAX_PAYMENT, minPaymentFor, placementTopUp, TIER_FLOOR, tierFor, type PaidTier } from "@/lib/placement/pricing";
import type { PlacementOverview } from "@/lib/placement/types";
import { useStore } from "@/lib/store";
import { EVENTS, track } from "@/lib/telemetry/track";

export namespace PlacementFlowTypes {
  export type Step = "choose" | "checkout" | "processing" | "failed";
}

const validOfferVersion = (value: string | undefined) =>
  value && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) ? value : undefined;

/** Рівень, якого сума досягає: доплата вище за ціну рівня дозволена, нижче за актуальну ціну ні. */
const changedQuote = (tier: PaidTier | undefined, amount: number, fresh: PlacementOverview["placement"]) =>
  tier !== undefined && (tier <= fresh.tier || amount < placementTopUp(tier, fresh.total, fresh.prices));

export const usePlacementFlow = () => {
  const placement = useStore(placementStore);
  const performers = usePerformers();
  const total = placement?.total ?? 0;
  const prices = placement?.prices ?? TIER_FLOOR;
  const current = placement?.tier ?? tierFor(total, prices);
  // null: плитка за замовчуванням (своя для того, хто вже на карті); інакше людина вибрала її сама.
  const [chosenBand, setChosenBand] = useState<Band | null>(null);
  // Доплата (не «разом»): null — за замовчуванням для плитки; інакше задана полем, кнопками чи повзунком.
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
  const comparison = useStore(placementComparisonStore);
  const standing = { current, total, prices };
  const suggestion = comparison && chosenBand === null ? comparisonTopUp(comparison, standing) : null;
  const selected: Band = chosenBand ?? (suggestion ? bandAfter(suggestion, standing) : defaultBand(current));
  // Межі повзунка в сумі «разом сплачено»; доплата = значення повзунка мінус сплачене.
  const range = bandRange(selected, total, prices);
  const amount = customAmount ?? suggestion ?? defaultTopUp(selected, standing);
  const minAmount = minPaymentFor(total);
  const grantedTier = placement?.grantedTier ?? null;
  const paidAfter = tierFor(total + amount, prices);
  const tierAfter = effectivePlacementTier(paidAfter, grantedTier);
  // Рівень для перевірки ціни на сервері: лише коли сума піднімає видимий рівень.
  const target = paidAfter > current ? (paidAfter as PaidTier) : undefined;
  const canPay = canPayTopUp(amount, total);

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
    setChosenBand(tier as Band);
    setCustomAmount(null);
  };

  // Поки людина друкує чи тягне повзунок: доплата одразу та, що на екрані (її й буде оплачено), без підрізання до мінімуму.
  const setAmount = (value: number | null) => setCustomAmount(value === null ? null : Math.min(MAX_PAYMENT, Math.max(0, Math.round(value))));

  // Після відпускання повзунка, виходу з поля чи кнопки «−/+»: доплата не менша за мінімальну, а вибір переходить
  // на плитку, у діапазон якої потрапляє сума «разом». Значення передаємо явно: стан після `setAmount` ще не оновився.
  const commitAmount = (value: number | null) => {
    const chosen = normalizeTopUp(value, total);
    if (chosen === null) {
      setChosenBand(selected);
      setCustomAmount(null);
      return;
    }
    setChosenBand(bandAfter(chosen, { current, total, prices }));
    setCustomAmount(chosen);
  };

  return {
    placement, overview, retryOverview, others, current, selected, select, step, setStep, error,
    history, setHistory, canPay, range, minAmount, total, setAmount, commitAmount, agreed, setAgreed, offerVersion, offerChanged, needed, amount, tierAfter, pay,
  };
};

export type PlacementFlow = ReturnType<typeof usePlacementFlow>;
