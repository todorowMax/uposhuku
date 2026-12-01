// lib/fees/restriction.ts
//
// Чи обмежений боржник. Одне чисте правило для сервера (lib/server/fee-gate.ts): прострочено найстаріше неоплачене
// й неспірне нарахування. Не обмежуємо, коли прапорець `fee_restrict` вимкнений для людини, оплата зараз неможлива
// (немає токена банку) або банк уже обробляє рахунок на суму, не меншу за прострочену.

import { overdueKop, type DueEntry } from "./due";

export namespace FeeRestrictionTypes {
  export interface Input {
    entries: readonly DueEntry[];
    now: number;
    /** Прапорець `fee_restrict` увімкнений для цієї людини. */
    enabled: boolean;
    /** Є токен банку: людина може заплатити. */
    bankReady: boolean;
    /** Сума рахунків комісії, які банк зараз обробляє (`processing`, `hold`), копійки. */
    pendingKop: number;
  }

  export interface Restriction {
    /** Прострочена сума, копійки. */
    overdueKop: number;
  }
}

export const feeRestrictionOf = ({ entries, now, enabled, bankReady, pendingKop }: FeeRestrictionTypes.Input): FeeRestrictionTypes.Restriction | null => {
  if (!enabled || !bankReady) return null;
  const overdue = overdueKop(entries, now);
  return overdue > 0 && pendingKop < overdue ? { overdueKop: overdue } : null;
};
