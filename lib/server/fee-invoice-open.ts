// lib/server/fee-invoice-open.ts
//
// Один платіжний рахунок комісії на людину. Перед новим питаємо банк про кожен незавершений: оплачений
// зараховуємо, той, що в обробці, лишаємо (нового не буде), неоплачений скасовуємо в банку. Сторінку оплати ми не
// зберігаємо, тож повернути людину на старий рахунок нема як. Дві вкладки одночасно розводить замок.

import { removeInvoice } from "@/lib/monobank/client";
import { logServer } from "@/lib/telemetry/log";
import { releaseAttempt, takeAttempt } from "./attempts";
import { getDb } from "./db";
import { bankFailure, FEE_RECONCILE_MAX_AGE_MS, syncFeeInvoice } from "./fee-reconcile";
import { expireFeeInvoice, getFeeInvoice, PENDING_STATUSES, UNFINISHED_STATUSES, type FeeInvoice } from "./fee-repo";

/** Скільки живе замок, якщо запит так і не зняв його (воркер обірвався). */
export const FEE_INVOICE_LOCK_MS = 2 * 60_000;

export namespace FeeInvoiceOpenTypes {
  /** `clear`: старий рахунок платежу вже не прийме; `paid`: його оплачено й зараховано; `pending`: банк обробляє гроші; `unavailable`: банк не відповів. */
  export type Outcome = "clear" | "paid" | "pending" | "unavailable";
  export type Locked<T> = { busy: true } | { busy: false; value: T };
}

/**
 * Виконує `run`, лише коли для людини зараз не створюється інший рахунок. Замок це атомарний рядок обліку спроб
 * (lib/server/attempts.ts): D1 виконує вставку з умовою цілком, тож двоє одночасних запитів його не візьмуть.
 */
export const withFeeInvoiceLock = async <T>(userId: string, run: () => Promise<T>): Promise<FeeInvoiceOpenTypes.Locked<T>> => {
  const db = getDb();
  const lock = await takeAttempt(db, { key: `feeInvoiceLock:${userId}`, kind: "rate", max: 1, windowMs: FEE_INVOICE_LOCK_MS });
  if (lock === null) return { busy: true };
  try {
    return { busy: false, value: await run() };
  } finally {
    await releaseAttempt(db, lock);
  }
};

const unavailable = (invoice: FeeInvoice, error: unknown): "unavailable" => {
  const { message, detail } = bankFailure(error);
  logServer({ level: "error", event: "fee_invoice_close_failed", message, detail: { id: invoice.id, invoiceId: invoice.invoiceId, ...detail } });
  return "unavailable";
};

/** `success` без зарахування (банк назвав іншу суму) оплаченим не вважаємо. */
const isPaid = (invoice: FeeInvoice | null): boolean => invoice?.status === "success" && invoice.paidAt !== null;

/** Що з рахунком у нас після звірки: null, коли він ще `created`. */
const settled = async (invoice: FeeInvoice): Promise<"clear" | "paid" | "pending" | null> => {
  const current = await getFeeInvoice(invoice.id, invoice.userId);
  if (isPaid(current)) return "paid";
  if (!current || !UNFINISHED_STATUSES.includes(current.status)) return "clear";
  return PENDING_STATUSES.includes(current.status) ? "pending" : null;
};

const closeInvoice = async (invoice: FeeInvoice, now: number): Promise<FeeInvoiceOpenTypes.Outcome> => {
  const first = await syncFeeInvoice(invoice, now);
  if ("failed" in first) return unavailable(invoice, first.failed);
  const known = await settled(invoice);
  if (known) return known;
  const removal = await removeInvoice(invoice.invoiceId).then(
    () => null,
    (failed: unknown) => ({ failed }),
  );
  if (removal) {
    // Скасувати не вдалося: можливо, людина саме платить, тож питаємо банк ще раз.
    const second = await syncFeeInvoice(invoice, now);
    if ("failed" in second) return unavailable(invoice, second.failed);
    const changed = await settled(invoice);
    if (changed) return changed;
    // Свіжий `created` досі можна оплатити; після строку життя банк платежу вже не прийме.
    if (now - invoice.createdAt < FEE_RECONCILE_MAX_AGE_MS) return unavailable(invoice, removal.failed);
  }
  await expireFeeInvoice(invoice.id, ["created"]);
  return (await settled(invoice)) ?? "unavailable";
};

/**
 * Розбирає всі незавершені рахунки людини; зупиняється на першому, через який новий створювати не можна. Наприкінці
 * перечитує всі: вебхук міг зарахувати вже закритий рахунок, поки розбирали наступні.
 */
export const closeFeeInvoices = async (invoices: FeeInvoice[], now = Date.now()): Promise<FeeInvoiceOpenTypes.Outcome> => {
  for (const invoice of invoices) {
    const outcome = await closeInvoice(invoice, now);
    if (outcome !== "clear") return outcome;
  }
  const current = await Promise.all(invoices.map((invoice) => getFeeInvoice(invoice.id, invoice.userId)));
  return current.some(isPaid) ? "paid" : "clear";
};
