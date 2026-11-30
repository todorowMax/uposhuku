// lib/server/fee-reconcile.ts
//
// Фонова звірка рахунків комісії (крок /api/internal/tick): вебхук міг не дійти, а сторінку людина закрила. Питаємо
// банк про незавершені рахунки й застосовуємо відповідь тією ж функцією, що й вебхук, тож оплата зараховується раз.

import { and, gte, inArray, lte, sql } from "drizzle-orm";
import { feeInvoices } from "@/db/schema";
import { getInvoiceStatus, MonobankError } from "@/lib/monobank/client";
import { logServer } from "@/lib/telemetry/log";
import { getDb } from "./db";
import { readVar } from "./env";
import { applyFeeInvoiceStatus, UNFINISHED_STATUSES } from "./fee-repo";

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

/** Свіжіші рахунки не чіпаємо: людина ще на сторінці банку, а відповідь принесе вебхук чи повернення на сайт. */
export const FEE_RECONCILE_MIN_AGE_MS = 2 * MINUTE_MS;
/**
 * Доки звіряємо: строк життя рахунку банку (24 години, бо `validity` не передаємо, docs/monobank-call-cheatsheet.md)
 * і ще доба запасу на оплату, зроблену під кінець строку. Старші банк уже не оплатить, тож не опитуємо.
 */
export const FEE_RECONCILE_MAX_AGE_MS = 2 * DAY_MS;
/** Скільки рахунків питаємо в банку за прохід. */
export const FEE_RECONCILE_LIMIT = 20;

export namespace FeeReconcileTypes {
  export type Report = { checked: number; credited: number; errors: number };
  export type Row = { id: string; invoiceId: string };
  export type Outcome = "credited" | "unchanged" | "error";
}

/** Звіряє один рахунок. Збій не зупиняє решту: у журнал ідуть назва помилки, код відповіді банку та id. */
const checkInvoice = async (row: FeeReconcileTypes.Row, now: number): Promise<FeeReconcileTypes.Outcome> => {
  try {
    const applied = await applyFeeInvoiceStatus(await getInvoiceStatus(row.invoiceId), now);
    return applied?.credited ? "credited" : "unchanged";
  } catch (error) {
    const bank = error instanceof MonobankError ? { status: error.status, code: error.code } : {};
    const message = error instanceof MonobankError ? "MonobankError" : error instanceof Error ? error.name : "unknown";
    logServer({ level: "error", event: "fee_reconcile_failed", message, detail: { id: row.id, invoiceId: row.invoiceId, ...bank } });
    return "error";
  }
};

export const reconcileFeeInvoices = async (now = Date.now()): Promise<FeeReconcileTypes.Report> => {
  const report = { checked: 0, credited: 0, errors: 0 };
  if (!readVar("MONOBANK_TOKEN")) return report;
  const rows = await getDb()
    .select({ id: feeInvoices.id, invoiceId: feeInvoices.invoiceId })
    .from(feeInvoices)
    .where(
      and(
        inArray(feeInvoices.status, UNFINISHED_STATUSES),
        gte(feeInvoices.createdAt, now - FEE_RECONCILE_MAX_AGE_MS),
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
