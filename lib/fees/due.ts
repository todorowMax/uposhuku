// lib/fees/due.ts
//
// Строк оплати комісії від найстарішого неоплаченого нарахування. Оплати гасять найстаріші нарахування першими (FIFO),
// строк це кінець кварталу, в якому зроблено перше нарахування, що лишилось не покритим, плюс 14 днів (lib/fees/period.ts).
// Нарахування під відкритим спором простроченими не вважаються, а скасоване модератором і саме скасування не рахуються.
// Чисті функції: нічого не читають, «зараз» передають ззовні.

import type { FeeTypes } from "./fees.types";
import { dueDateFor } from "./period";

/** Запис журналу для строку: сума зі знаком і час запису (мс). */
export interface DueEntry extends FeeTypes.Amounted {
  createdAt: number;
  /** Повернута банком оплата (додатна сума): скасовує оплату, а не додає нове нарахування. */
  reversal?: boolean;
  /** Ключ нарахування (угода, етап, номер): за ним його знаходить скасування. */
  key?: string;
  /** Коригування модератора, яке скасовує нарахування з цим ключем: обидва записи випадають із розрахунку. */
  voids?: string;
  /** Нарахування під відкритим спором («на розгляді»). */
  disputed?: boolean;
}

/** Початок id коригування, яким модератор скасовує нарахування («платежу не було»). */
export const VOID_ENTRY_PREFIX = "fee_void_";

/** Ключ нарахування для `key` і `voids`. */
export const accrualKey = (dealId: string, stageId: string, round: number): string => `${dealId}:${stageId}:${round}`;

/**
 * ISO строку або null, коли боргу немає. Нарахування (додатні суми) йдуть за часом; усе від'ємне (оплати, мінусові
 * коригування) разом спрямовується на найстаріші з них. Додатне коригування рахується нарахуванням на свій час,
 * крім повернення оплати: воно зменшує сплачене, тож строк стає таким, ніби тієї оплати не було.
 */
export const dueDateOf = (all: readonly DueEntry[]): string | null => {
  const voided = new Set(all.flatMap((entry) => (entry.voids ? [entry.voids] : [])));
  const entries = all.filter((entry) => !entry.voids && !entry.disputed && !(entry.key && voided.has(entry.key)));
  let credit = entries.reduce((sum, entry) => (entry.amountKop < 0 || entry.reversal ? sum - entry.amountKop : sum), 0);
  const charges = entries.filter((entry) => entry.amountKop > 0 && !entry.reversal).sort((a, b) => a.createdAt - b.createdAt);
  for (const charge of charges) {
    if (credit < charge.amountKop) return dueDateFor(charge.createdAt);
    credit -= charge.amountKop;
  }
  return null;
};

/** Чи є прострочений борг: те, що спитає обмеження для боржника. Спірні й скасовані нарахування простроченими не є. */
export const isFeeOverdue = (entries: readonly DueEntry[], now: number): boolean => {
  const due = dueDateOf(entries);
  return due !== null && Date.parse(due) < now;
};
