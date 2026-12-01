"use client";

// lib/deals/client.ts
//
// Угоди в браузері: стан за запитами, опитування (поки немає WebSocket),
// дії замовника. Стани й правила — у lib/deals/machine.ts.

import { useEffect } from "react";
import { ApiError, problemError } from "@/lib/auth/client";
import { createStore, useStore } from "@/lib/store";
import { startPolling } from "@/lib/realtime/client";
import { useActiveRequest } from "@/lib/requests/offers";
import type { Deal, DealAction, DealDraft, DealMethod, PerformerAction } from "./types";

/** Угоди за id запиту. */
export const dealsStore = createStore<Record<string, Deal[]>>({});

const POLL_MS = 3000;

const call = async <T,>(input: string, init?: RequestInit): Promise<T> => {
  let response: Response;
  try {
    response = await fetch(input, {
      ...init,
      cache: "no-store",
      headers: init?.body ? { "content-type": "application/json", ...init.headers } : init?.headers,
    });
  } catch {
    throw new ApiError("Немає зв'язку. Перевірте інтернет і спробуйте ще раз.");
  }
  const data = (await response.json().catch(() => null)) as (T & { detail?: string; title?: string; code?: string }) | null;
  if (!response.ok) throw problemError(data);
  return data as T;
};

/** Той самий запит до API з людськими помилками: для сусідніх клієнтів (реквізити). */
export { call as callApi };

const put = (requestId: string, deals: Deal[]) => dealsStore.set({ ...dealsStore.get(), [requestId]: deals });

export const loadDeals = async (requestId: string) => {
  try {
    const { deals } = await call<{ deals: Deal[] }>(`/api/deals?requestId=${encodeURIComponent(requestId)}`);
    put(requestId, deals);
  } catch {
    // Мережа моргнула: лишаємо, що було.
  }
};

/** Оновити одну угоду в сховищі після дії. */
const replace = (deal: Deal) => {
  const current = dealsStore.get()[deal.requestId] ?? [];
  put(deal.requestId, current.some((item) => item.id === deal.id) ? current.map((item) => (item.id === deal.id ? deal : item)) : [deal, ...current]);
};

export const proposeDeal = async (draft: DealDraft) => {
  const { deal } = await call<{ deal: Deal }>("/api/deals", { method: "POST", body: JSON.stringify(draft) });
  replace(deal);
  return deal;
};

export const dealAction = async (deal: Deal, action: DealAction, extra: { stageId?: string; code?: string; via?: string } = {}) => {
  const { deal: next } = await call<{ deal: Deal }>(`/api/deals/${encodeURIComponent(deal.id)}`, {
    method: "POST",
    body: JSON.stringify({ action, stageId: extra.stageId, ...(extra.code ? { code: extra.code } : {}), ...(extra.via ? { via: extra.via } : {}) }),
  });
  replace(next);
  return next;
};

/** Позначка оплати в угоді з комісією: скасувати її чи відкрити спір. Список угод замовника оновлюємо й у сховищі. */
export const feeMarkAction = async (deal: Deal, input: { action: "undo" | "dispute"; stageId: string; reason?: string }, role: "customer" | "performer") => {
  const { deal: next } = await call<{ deal: Deal }>(`/api/deals/${encodeURIComponent(deal.id)}/fee-mark`, { method: "POST", body: JSON.stringify(input) });
  if (role === "customer") replace(next);
  return next;
};

/** Умови, які виставляє сторона розмови без запиту. Платить завжди замовник. */
export const proposeTerms = async (conversationId: string, terms: { title: string; description: string; criteria: string; method: DealMethod; stages: DealDraft["stages"] }) => {
  await call<unknown>(`/api/conversations/${encodeURIComponent(conversationId)}/deals`, { method: "POST", body: JSON.stringify(terms) });
};

/** Усі живі угоди з цією людиною в розмові: замовник бачить свої, виконавець запропоновані йому. */
export const fetchPartyDeals = async (conversation: { id: string; performerId: string; role: "customer" | "performer" }): Promise<Deal[]> => {
  const url = conversation.role === "performer" ? `/api/deals?as=performer&conversation=${encodeURIComponent(conversation.id)}` : "/api/deals";
  const { deals } = await call<{ deals: Deal[] }>(url);
  const mine = conversation.role === "performer" ? deals : deals.filter((deal) => deal.performer.id === conversation.performerId);
  return mine.filter((deal) => deal.status !== "declined" && deal.status !== "cancelled");
};

/** Дія виконавця з угодою: прийняти, відхилити, підтвердити оплату, здати етап, відкликати умови. */
export const performerAction = async (deal: Deal, action: PerformerAction, extra: { deliveryText?: string; deliveryLink?: string } = {}) => {
  const { deal: next } = await call<{ deal: Deal }>(`/api/deals/${encodeURIComponent(deal.id)}`, { method: "POST", body: JSON.stringify({ as: "performer", action, ...extra }) });
  return next;
};

/** Рахунок на оплату етапу безпечної угоди: сторінка банку, куди веде кнопка «Перейти до оплати». */
export const startPayment = async (deal: Deal): Promise<string> => {
  const { pageUrl } = await call<{ pageUrl: string }>(`/api/deals/${encodeURIComponent(deal.id)}/pay`, { method: "POST" });
  return pageUrl;
};

/** Стан оплати поточного етапу за банком (сервер перепитує його). Угоду оновлюємо в сховищі. */
export const checkPayment = async (dealId: string): Promise<{ status: string | null; deal: Deal }> => {
  const result = await call<{ status: string | null; deal: Deal }>(`/api/deals/${encodeURIComponent(dealId)}/pay`);
  replace(result.deal);
  return result;
};

/**
 * Тримає угоди активного запиту свіжими: виконавець у заглушці відповідає
 * за таймером, і картка запиту, вкладка чату й підказки мають це бачити
 * без перезавантаження. Монтується один раз на сторінці.
 */
export function DealSync() {
  const request = useActiveRequest();
  const id = request?.status === "open" ? request.id : null;
  useEffect(() => {
    if (!id) return;
    void loadDeals(id);
    return startPolling(() => void loadDeals(id), POLL_MS, ["deal"]);
  }, [id]);
  return null;
}

const EMPTY: Deal[] = [];
export const useDeals = (requestId: string | null | undefined): Deal[] => {
  const all = useStore(dealsStore);
  return (requestId ? all[requestId] : undefined) ?? EMPTY;
};

/** Код на пошту замовника для приймання етапу від 10 000 ₴. */
export const requestReleaseCode = (dealId: string) => call<{ sent: boolean }>(`/api/deals/${encodeURIComponent(dealId)}/release-code`, { method: "POST" });
