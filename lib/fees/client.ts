"use client";

// lib/fees/client.ts
//
// Рахунок комісії в браузері: що людина винна, відкритий екран «Комісія платформи», створення рахунку в банку й
// звірка його стану. Сервер рахує все сам (lib/server/fee-repo.ts), тут лише читаємо й показуємо.

import { useEffect } from "react";
import { callApi } from "@/lib/deals/client";
import { createStore, useStore } from "@/lib/store";
import { feeSheetStore } from "./gate";
import type { FeeTypes } from "./fees.types";

/** Рахунок людини; null, поки не завантажили або людина вийшла. */
export const feesStore = createStore<FeeTypes.Overview | null>(null);
/** Екран «Комісія платформи» відкритий. */
export const feesOpenStore = createStore(false);

/** Останнє завантаження впало. Потрібно лише тоді, коли в сховищі ще нічого немає. */
const feesFailedStore = createStore(false);

/** Завантажує рахунок і кладе його в сховище: меню бере звідти борг, екран свіжі рядки. */
export const loadFees = async (): Promise<FeeTypes.Overview> => {
  feesFailedStore.set(false);
  try {
    const overview = await callApi<FeeTypes.Overview>("/api/fees");
    feesStore.set(overview);
    return overview;
  } catch (error) {
    feesFailedStore.set(true);
    throw error;
  }
};

/** Те саме без помилки: меню й форма не мають ламатися, коли рахунок не завантажився. */
export const refreshFees = async (): Promise<void> => {
  try {
    await loadFees();
  } catch {
    // Лишаємо, що було: екран «Комісія платформи» сам покаже помилку й «Спробувати ще».
  }
};

/** Створює рахунок у банку на весь борг. Далі людину ведемо на `pageUrl`; оплату в журнал пише вебхук чи звірка. */
export const startFeePayment = (): Promise<FeeTypes.InvoiceStart> => callApi<FeeTypes.InvoiceStart>("/api/fees/invoice", { method: "POST", body: JSON.stringify({}) });

/** Стан рахунку; поки він не фінальний, сервер сам питає банк. */
export const checkFeeInvoice = (id: string): Promise<FeeTypes.InvoiceCheck> => callApi<FeeTypes.InvoiceCheck>(`/api/fees/invoices/${encodeURIComponent(id)}`);

export const forgetFees = () => {
  feesStore.set(null);
  feesFailedStore.set(false);
  feesOpenStore.set(false);
  feeSheetStore.set(null);
};

/**
 * Чи нараховується комісія за фактом цій людині (для форм умов). Підвантажує рахунок, якщо його ще немає. «Вимкнено»
 * лише після відповіді сервера; поки її немає, `loading` чи `error`, і `retry` питає знову.
 */
export const useFeeStatus = (): { status: FeeTypes.Status; retry: () => void } => {
  const overview = useStore(feesStore);
  const failed = useStore(feesFailedStore);
  useEffect(() => {
    if (feesStore.get() === null) void refreshFees();
  }, []);
  const retry = () => void refreshFees();
  if (overview) return { status: overview.enabled ? "on" : "off", retry };
  return { status: failed ? "error" : "loading", retry };
};
