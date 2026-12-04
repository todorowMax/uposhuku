"use client";

// Повернення з оплати: Monobank веде назад на `/?placement=<id рахунку>`. Читаємо параметр,
// прибираємо його з адреси, відкриваємо панель і питаємо сервер про стан рахунку (до 5 разів
// з паузою 2 с, поки банк не дасть фінальний статус).

import { useEffect } from "react";
import { sessionStore } from "@/lib/auth/client";
import { checkPlacementInvoice, placementOpenStore, placementStore, settlePlacement } from "@/lib/placement/client";
import type { InvoiceCheck, InvoiceStatus, PendingPlacementInvoice } from "@/lib/placement/types";
import { createStore, useStore } from "@/lib/store";

export type PlacementReturn = "checking" | "paid" | "failed" | "pending" | "created";
export type PlacementReturnInvoice = Pick<PendingPlacementInvoice, "id"> & Partial<Pick<PendingPlacementInvoice, "amount" | "status">>;

const ATTEMPTS = 5;
const PAUSE_MS = 2000;
const FAILED = new Set(["failure", "expired", "reversed"]);

// Сховища, а не useState: id з адреси читаємо в ефекті, а запис у сховище не каскадує рендери.
const invoiceStore = createStore<PlacementReturnInvoice | null>(null);
const stateStore = createStore<PlacementReturn | null>(null);

const wait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

/** Один раз за відкриття сторінки: id рахунку з адреси, і параметр зникає. */
const takeInvoiceId = (): string | null => {
  const url = new URL(window.location.href);
  const id = url.searchParams.get("placement");
  if (!id) return null;
  url.searchParams.delete("placement");
  window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  return id;
};

const dismiss = () => {
  invoiceStore.set(null);
  stateStore.set(null);
};

const check = (invoice: PlacementReturnInvoice) => {
  invoiceStore.set({ ...invoice });
  stateStore.set("checking");
};

const resultState = async ({ status, placement }: InvoiceCheck): Promise<"paid" | "failed" | null> => {
  if (FAILED.has(status)) return "failed";
  if (status !== "success") return null;
  return settlePlacement(placement).then(() => "paid" as const).catch(() => null);
};

const checkInvoiceOnce = async (id: string, cancelled: () => boolean) => {
  const result = await checkPlacementInvoice(id).catch(() => null);
  if (!result || cancelled()) return null;
  placementStore.set(result.placement);
  return { status: result.status, state: await resultState(result) };
};

const followInvoice = async (invoice: PlacementReturnInvoice, cancelled: () => boolean): Promise<PlacementReturn | undefined> => {
  let latest: InvoiceStatus | undefined = invoice.status;
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    if (attempt > 0) await wait(PAUSE_MS);
    if (cancelled()) return;
    const result = await checkInvoiceOnce(invoice.id, cancelled);
    if (!result) continue;
    if (result.state) return result.state;
    latest = result.status;
  }
  return latest === "created" ? "created" : "pending";
};

export const usePlacementReturn = () => {
  const session = useStore(sessionStore);
  const invoice = useStore(invoiceStore);
  const state = useStore(stateStore);

  useEffect(() => {
    const id = takeInvoiceId();
    if (!id) return;
    check({ id });
    placementOpenStore.set(true);
  }, []);

  useEffect(() => {
    if (!invoice || session.status !== "user") return;
    let cancelled = false;
    void followInvoice(invoice, () => cancelled).then((state) => {
      if (!cancelled && state) stateStore.set(state);
    });
    return () => {
      cancelled = true;
    };
  }, [invoice, session]);

  return { state, invoice, check, dismiss };
};
