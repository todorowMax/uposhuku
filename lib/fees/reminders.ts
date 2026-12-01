// lib/fees/reminders.ts
//
// Коли нагадувати про строк оплати комісії: за 14 і за 3 дні, того самого дня та через 7 днів після. Дні рахуємо за
// київським календарем. Чиста функція: «зараз» передають ззовні, повтор спиняє позначка в `fee_reminders`.

import { kyivDayIndex } from "./period";

export namespace FeeReminderTypes {
  export type Stage = "d14" | "d3" | "due" | "late7";
}

/**
 * Яке нагадування належить зараз для строку `dueAt` (ISO), або null. Пропущене не наздоганяємо: пізніше вікно
 * замінює раніше, а між днем строку й сьомим днем після нього мовчимо.
 */
export const feeReminderStage = (dueAt: string, now: number): FeeReminderTypes.Stage | null => {
  const daysLeft = kyivDayIndex(Date.parse(dueAt)) - kyivDayIndex(now);
  if (daysLeft > 14) return null;
  if (daysLeft > 3) return "d14";
  if (daysLeft > 0) return "d3";
  if (daysLeft === 0) return "due";
  return daysLeft <= -7 ? "late7" : null;
};
