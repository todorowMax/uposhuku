// lib/placement/amount.ts
//
// Сума доплати у вікні «Ваше розміщення». Один зміст для всіх елементів: повзунок і шкала показують,
// скільки буде сплачено разом після оплати, а поле, плитка й кнопка оплати показують доплату
// (разом мінус уже сплачене). Плитки-діапазони: «Старт» тримає ціни рівнів 2–3, «Професійний» 4–5, «Топ» 6.
// Чисті функції без браузера: їх перевіряють тести й ними користується хук вікна.

import type { PlacementTier } from "@/lib/map/types";
import { MAX_PAYMENT, minPaymentFor, SLIDER_MAX, tierFor, type TierPrices } from "./pricing";

export type Band = 2 | 4 | 6;
/** Чинний (видимий) рівень, сплачена сума й ціни рівнів. */
export type Standing = { current: PlacementTier; total: number; prices: TierPrices };
export const BANDS: readonly Band[] = [2, 4, 6];
const NEXT_BAND: Record<Band, Band | undefined> = { 2: 4, 4: 6, 6: undefined };

/** Плитка, у діапазон якої потрапляє рівень. */
export const bandOf = (tier: PlacementTier): Band => (tier >= 6 ? 6 : tier >= 4 ? 4 : 2);

/** Плитка, вибрана при відкритті: для того, хто вже на карті, його власна, без доплати; новому — «Топ», як і було. */
export const defaultBand = (current: PlacementTier): Band => (current >= 2 ? bandOf(current) : 6);

/** Доплата за замовчуванням: на своїй плитці нуль (людина ще нічого не вибрала), на іншій найменша, що до неї доводить. */
export const defaultTopUp = (band: Band, { current, total, prices }: Standing) =>
  current >= 2 && band === bandOf(current) ? 0 : Math.min(MAX_PAYMENT, Math.max(minPaymentFor(total), prices[band] - total));

/** Межі повзунка в сумі «разом сплачено»: від початку діапазону плитки (або вже сплаченого) до початку наступної. */
export const bandRange = (band: Band, total: number, prices: TierPrices) => {
  const next = NEXT_BAND[band];
  const min = Math.max(prices[band], total);
  const max = Math.min(total + MAX_PAYMENT, next ? prices[next] : Math.max(SLIDER_MAX, prices[6]));
  return { min, max: Math.max(min, max) };
};

/**
 * Остаточна доплата після вводу, стрілок чи повзунка: ціле число від найменшої оплати до MAX_PAYMENT.
 * Нуль чи порожньо — доплату не вибрано (null).
 */
export const normalizeTopUp = (raw: number | null, total: number): number | null => {
  if (raw === null || !Number.isFinite(raw) || raw <= 0) return null;
  return Math.min(MAX_PAYMENT, Math.max(minPaymentFor(total), Math.round(raw)));
};

/** Плитка, на яку переходить вибір після доплати: діапазон суми «разом», не нижче за плитку чинного рівня. */
export const bandAfter = (topUp: number, { current, total, prices }: Standing): Band => {
  const reached = bandOf(tierFor(total + topUp, prices));
  const own = current >= 2 ? bandOf(current) : 2;
  return reached > own ? reached : own;
};

/** Чи можна платити цю доплату: сервер перевіряє ті самі межі. */
export const canPayTopUp = (topUp: number, total: number) => topUp >= minPaymentFor(total) && topUp <= MAX_PAYMENT;

/** Найменша разова доплата для більшої суми на рівні іншого профілю чи вище. */
export const comparisonTopUp = (target: { tier: PlacementTier; total: number }, { current, total, prices }: Standing) => {
  if (current > target.tier || (current === target.tier && total > target.total)) return null;
  const floor = target.tier > current && target.tier !== 1 ? prices[target.tier] : 0;
  const amount = Math.max(minPaymentFor(total), target.total + 1 - total, floor - total);
  return amount <= MAX_PAYMENT ? amount : null;
};
