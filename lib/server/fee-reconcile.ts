// lib/server/fee-reconcile.ts
//
// Звірка рахунків комісії з банком: крок /api/internal/tick (вебхук міг не дійти, а сторінку людина закрила),
// «Перевірити статус» і перевірка перед новим рахунком. Відповідь банку застосовуємо тією ж функцією, що й вебхук,
// тож оплата зараховується раз.

import { and, gte, inArray, lte, or, sql } from "drizzle-orm";
import { feeInvoices } from "@/db/schema";
import { getFeeInvoiceStatus, MonobankError } from "@/lib/monobank/client";
import { logServer } from "@/lib/telemetry/log";
import { getDb } from "./db";
import { readVar } from "./env";
import { applyFeeInvoiceStatus, expireFeeInvoice, PENDING_STATUSES, UNFINISHED_STATUSES, type AppliedFeeInvoice } from "./fee-repo";

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

/** Свіжіші рахунки не чіпаємо: людина ще на сторінці банку, а відповідь принесе вебхук чи повернення на сайт. */
export const FEE_RECONCILE_MIN_AGE_MS = 2 * MINUTE_MS;
/**
 * Строк життя рахунку банку (24 години, бо `validity` не передаємо, docs/monobank-call-cheatsheet.md) і ще доба
 * запасу на оплату, зроблену під кінець строку. Старші банк уже не оплатить, тож `created` далі не опитуємо;
 * рахунок в обробці опитуємо й після цього, доки банк не назве кінцевий статус.
 */
export const FEE_RECONCILE_MAX_AGE_MS = 2 * DAY_MS;
/** Скільки рахунків питаємо в банку за прохід. */
export const FEE_RECONCILE_LIMIT = 20;

export namespace FeeReconcileTypes {
  export type Report = { checked: number; credited: number; errors: number };
  export type Row = { id: string; invoiceId: string; createdAt: number };
  export type Outcome = "credited" | "unchanged" | "error";
  /** `failed`: банк не відповів, у рядку нічого не змінено. */
  export type Sync = { applied: AppliedFeeInvoice | null } | { failed: unknown };
}

/**
 * Питає банк про рахунок і застосовує відповідь. Рахунок, старший за строк життя, про який банк відповідає 404
 * (не знайдено), закриваємо: оплатити його вже не можна, а без цього він замикав би оплату назавжди.
 */
export const syncFeeInvoice = async (row: FeeReconcileTypes.Row, now = Date.now()): Promise<FeeReconcileTypes.Sync> => {
  const answer = await getFeeInvoiceStatus(row.invoiceId).then(
    (status) => ({ status }),
    (failed: unknown) => ({ failed }),
  );
  if ("status" in answer) return { applied: await applyFeeInvoiceStatus(answer.status, now) };
  const unknownToBank = answer.failed instanceof MonobankError && answer.failed.status === 404;
  if (!unknownToBank || now - row.createdAt < FEE_RECONCILE_MAX_AGE_MS) return answer;
  logServer({ level: "warn", event: "fee_invoice_gone", message: "Банк не знає старого рахунку комісії", detail: { id: row.id, invoiceId: row.invoiceId } });
  await expireFeeInvoice(row.id, UNFINISHED_STATUSES);
  return { applied: null };
};

/** Що пишемо в журнал про збій: назва помилки, а для банку код відповіді. Тексту помилки в журналі немає. */
export const bankFailure = (error: unknown) => ({
  message: error instanceof MonobankError ? "MonobankError" : error instanceof Error ? error.name : "unknown",
  detail: error instanceof MonobankError ? { status: error.status, code: error.code } : {},
});

/** Звіряє один рахунок. Збій не зупиняє решту. */
const checkInvoice = async (row: FeeReconcileTypes.Row, now: number): Promise<FeeReconcileTypes.Outcome> => {
  const failed = (error: unknown): "error" => {
    const { message, detail } = bankFailure(error);
    logServer({ level: "error", event: "fee_reconcile_failed", message, detail: { id: row.id, invoiceId: row.invoiceId, ...detail } });
    return "error";
  };
  try {
    const result = await syncFeeInvoice(row, now);
    if ("failed" in result) return failed(result.failed);
    return result.applied?.credited ? "credited" : "unchanged";
  } catch (error) {
    return failed(error);
  }
};

export const reconcileFeeInvoices = async (now = Date.now()): Promise<FeeReconcileTypes.Report> => {
  const report = { checked: 0, credited: 0, errors: 0 };
  if (!readVar("MONOBANK_TOKEN")) return report;
  const rows = await getDb()
    .select({ id: feeInvoices.id, invoiceId: feeInvoices.invoiceId, createdAt: feeInvoices.createdAt })
    .from(feeInvoices)
    .where(
      and(
        inArray(feeInvoices.status, UNFINISHED_STATUSES),
        or(gte(feeInvoices.createdAt, now - FEE_RECONCILE_MAX_AGE_MS), inArray(feeInvoices.status, PENDING_STATUSES)),
        lte(feeInvoices.createdAt, now - FEE_RECONCILE_MIN_AGE_MS),
      ),
    )
    // Спершу ті, що в обробці; решту у випадковому порядку, щоб за межею пакета ніхто не чекав вічно.
    .orderBy(sql`${feeInvoices.status} = 'created'`, sql`random()`)
    .limit(FEE_RECONCILE_LIMIT);
  for (const row of rows) {
    const outcome = await checkInvoice(row, now);
    report.checked += 1;
    if (outcome === "credited") report.credited += 1;
    if (outcome === "error") report.errors += 1;
  }
  return report;
};
