"use client";

// components/fees/use-fees-screen.ts
//
// Логіка екрана «Комісія платформи»: свіжі дані за відкриттям, стан завантаження, оплата (рахунок у банку й перехід на його
// сторінку), рахунок в обробці з повторною звіркою, результат повернення з банку чи вже зарахованої оплати.

import { useCallback, useEffect, useState } from "react";
import { ApiError } from "@/lib/auth/client";
import { checkFeeInvoice, feesOpenStore, feesStore, loadFees, startFeePayment } from "@/lib/fees/client";
import { FEE_ALREADY_PAID_CODE } from "@/lib/fees/codes";
import { debtKop, invoiceOutcome } from "@/lib/fees/view";
import { useStore } from "@/lib/store";
import { feesReturnStore } from "./use-fees-return";

export type FeesLoad = "loading" | "ready" | "error";

export const useFeesScreen = () => {
  const open = useStore(feesOpenStore);
  const overview = useStore(feesStore);
  const returned = useStore(feesReturnStore);
  const [failed, setFailed] = useState(false);
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);
  const [checkFailed, setCheckFailed] = useState(false);

  // Свіжі дані за відкриттям; без стану в тілі ефекту: «завантажується» це відсутність даних і помилки.
  const fetchFresh = useCallback(() => loadFees().then(() => setFailed(false), () => setFailed(true)), []);
  useEffect(() => {
    void fetchFresh();
  }, [fetchFresh]);
  const reload = () => {
    setFailed(false);
    void fetchFresh();
  };
  const load: FeesLoad = overview ? "ready" : failed ? "error" : "loading";

  // «Назад» зі сторінки банку відновлює сторінку з кешу: кнопка досі крутиться, а рахунок уже міг змінитися.
  useEffect(() => {
    const onShow = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      // Поки не перечитали, платити нема чим: старі дані прибираємо.
      feesStore.set(null);
      setPaying(false);
      void fetchFresh();
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, [fetchFresh]);

  const pay = async () => {
    setPaying(true);
    setPayError(null);
    try {
      const { pageUrl } = await startFeePayment();
      window.location.assign(pageUrl);
    } catch (reason) {
      const alreadyPaid = reason instanceof ApiError && reason.code === FEE_ALREADY_PAID_CODE;
      if (!alreadyPaid) setPayError(reason instanceof Error ? reason.message : "Не вдалося створити рахунок. Спробуйте ще раз.");
      // Відмова могла бути через рахунок в обробці, уже зараховану оплату чи погашений борг: перечитуємо рахунок.
      await fetchFresh();
      // Те саме, що після повернення з банку з оплаченим рахунком.
      if (alreadyPaid) feesReturnStore.set("paid");
      setPaying(false);
    }
  };

  /** Звіряє той самий рахунок із банком: нового не створює. */
  const recheck = async (invoiceId: string) => {
    setCheckFailed(false);
    setPayError(null);
    feesReturnStore.set("checking");
    try {
      const { status } = await checkFeeInvoice(invoiceId);
      await fetchFresh();
      feesReturnStore.set(invoiceOutcome(status));
    } catch {
      feesReturnStore.set(null);
      setCheckFailed(true);
    }
  };

  const onOpenChange = (next: boolean) => feesOpenStore.set(next);
  const debt = debtKop(overview?.balanceKop ?? 0);
  return { open, onOpenChange, overview, load, reload, debt, paying, payError, pay, returned, recheck, checkFailed };
};
