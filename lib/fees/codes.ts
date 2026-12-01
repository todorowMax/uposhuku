// lib/fees/codes.ts
//
// Коди відмов через борг комісії, спільні для сервера й клієнта.

/** Людина сама боржник: клієнт відкриває шторку «Сплатіть … щоб продовжити». */
export const FEE_OVERDUE_CODE = "fee_overdue";
/** Боржник друга сторона угоди: платити тут нема чого, тож лише пояснення. */
export const FEE_COUNTERPARTY_CODE = "fee_overdue_counterparty";
export const FEE_COUNTERPARTY_DETAIL = "Прийняти цю угоду зараз не можна: друга сторона поки не може укладати нові угоди.";
