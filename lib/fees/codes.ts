// lib/fees/codes.ts
//
// Коди відмов у потоці комісії (борг і оплата), спільні для сервера й клієнта.

/** Людина сама боржник: клієнт відкриває шторку «Сплатіть … щоб продовжити». */
export const FEE_OVERDUE_CODE = "fee_overdue";
/** Боржник друга сторона угоди: платити тут нема чого, тож лише пояснення. */
export const FEE_COUNTERPARTY_CODE = "fee_overdue_counterparty";
export const FEE_COUNTERPARTY_DETAIL = "Прийняти цю угоду зараз не можна: друга сторона поки не може укладати нові угоди.";
/** Попередній рахунок виявився оплаченим: нового не створюємо, клієнт перечитує борг і показує успішну оплату. */
export const FEE_ALREADY_PAID_CODE = "fee_already_paid";
