// lib/server/placement-invoice-repo.ts
//
// Рахунки Monobank за розміщення на карті. Рахунок створює POST /api/placement, його статус
// приносить вебхук або звірка з банком (GET /api/placement/invoices/[id]). Оплату в `payments`
// зараховує лише `success`, рівно раз: id платежу виводиться з id рахунку (`pay_mono_<invoiceId>`),
// тож повтор події чи гонка вебхука зі звіркою вставку не задвоїть. Суми рахунку в гривнях.

import { and, desc, eq, exists, gte, inArray, isNull, lt, notExists, sql } from "drizzle-orm";
import { payments, placementInvoices } from "@/db/schema";
import type { InvoiceStatusResponse } from "@/lib/monobank/client";
import type { PendingPlacementInvoice } from "@/lib/placement/types";
import { getDb } from "./db";
import { tierAfterPayment } from "./placement-repo";
import { nextPlacementLedgerTime } from "./placement-ledger";
import { logPlacementStatusConflict } from "./placement-payment-log";

/** Статуси, після яких клієнт припиняє опитування. Повернення може прийти вебхуком. */
export const FINAL_STATUSES: readonly string[] = ["success", "failure", "expired", "reversed"];

export interface PlacementInvoice {
  id: string;
  userId: string;
  invoiceId: string;
  amount: number;
  status: string;
  createdAt: number;
}

export const RECHECK_PLACEMENT_FAILURES = ["failure", "expired"] as const;
export const PENDING_PLACEMENT_STATUSES = ["processing", "hold"] as const;

export const toInvoice = (row: typeof placementInvoices.$inferSelect): PlacementInvoice => ({
  id: row.id,
  userId: row.userId,
  invoiceId: row.invoiceId,
  amount: row.amount,
  status: row.status,
  createdAt: row.createdAt,
});

/** Наш id рахунку відомий до виклику банку: він іде в `reference` і в `redirectUrl`. */
export const newPlacementInvoiceId = () => `pin_${crypto.randomUUID().slice(0, 8)}`;

export interface NewPlacementInvoice {
  id: string;
  userId: string;
  amount: number;
  invoiceId: string;
  offerVersion: string;
  offerAcceptedAt: number;
}

/** Записує рахунок, який створили в банку. Початковий статус «created»: далі його міняє вебхук. */
export const createPlacementInvoice = async (input: NewPlacementInvoice, now = Date.now()): Promise<PlacementInvoice> => {
  const row = {
    id: input.id,
    userId: input.userId,
    invoiceId: input.invoiceId,
    amount: input.amount,
    offerVersion: input.offerVersion,
    offerAcceptedAt: input.offerAcceptedAt,
    status: "created",
    modifiedDate: null,
    createdAt: now,
    updatedAt: now,
  };
  await getDb().insert(placementInvoices).values(row);
  return toInvoice(row);
};

/** Рахунок бачить лише його власник. */
export const getPlacementInvoice = async (id: string, userId: string): Promise<PlacementInvoice | null> => {
  const [row] = await getDb()
    .select()
    .from(placementInvoices)
    .where(and(eq(placementInvoices.id, id), eq(placementInvoices.userId, userId)))
    .limit(1);
  return row ? toInvoice(row) : null;
};

export const getPendingPlacementInvoice = async (userId: string): Promise<PendingPlacementInvoice | null> => {
  const [row] = await getDb()
    .select({ id: placementInvoices.id, amount: placementInvoices.amount, status: placementInvoices.status })
    .from(placementInvoices)
    .where(and(eq(placementInvoices.userId, userId), inArray(placementInvoices.status, ["creating", "created", ...PENDING_PLACEMENT_STATUSES])))
    .orderBy(sql`case when ${placementInvoices.status} = 'created' then 1 else 0 end`, desc(placementInvoices.createdAt), desc(placementInvoices.id))
    .limit(1);
  return row ? { ...row, status: row.status as PendingPlacementInvoice["status"] } : null;
};

export interface AppliedInvoice {
  credited: boolean;
  reversed?: true;
  userId: string;
  amount: number;
}

const UNFINISHED = ["created", ...PENDING_PLACEMENT_STATUSES];
const paymentIdOf = (id: string) => "pay_mono_" + id;

const readSnapshot = async (invoiceId: string) => {
  const [snapshot] = await getDb().select({ row: placementInvoices, payment: { userId: payments.userId, amount: payments.amount, createdAt: payments.createdAt } })
    .from(placementInvoices)
    .leftJoin(payments, eq(payments.id, paymentIdOf(invoiceId)))
    .where(eq(placementInvoices.invoiceId, invoiceId)).limit(1);
  return snapshot ?? null;
};

export type PlacementInvoiceSnapshot = NonNullable<Awaited<ReturnType<typeof readSnapshot>>>;

export const getPlacementInvoiceSnapshot = (invoice: PlacementInvoice) => readSnapshot(invoice.invoiceId);

const timestamp = (value: string | null) => value && /T.*(?:Z|[+-][0-9]{2}:[0-9]{2})$/i.test(value) ? Date.parse(value) : NaN;

const sameSnapshot = (current: PlacementInvoiceSnapshot, observed: PlacementInvoiceSnapshot) =>
  current.row.id === observed.row.id && current.row.status === observed.row.status && current.row.modifiedDate === observed.row.modifiedDate &&
  current.row.updatedAt === observed.row.updatedAt && current.payment?.userId === observed.payment?.userId && current.payment?.amount === observed.payment?.amount &&
  current.payment?.createdAt === observed.payment?.createdAt;

export const invalidPlacementBankStatus = (status: InvoiceStatusResponse, { row, payment }: PlacementInvoiceSnapshot) => {
  if (status.reference && status.reference !== row.id) return "identity";
  if (!Number.isFinite(timestamp(status.modifiedDate))) return "timestamp";
  if (status.amount !== row.amount * 100 || (status.ccy !== undefined && status.ccy !== 980)) return "amount";
  if (payment && (payment.userId !== row.userId || payment.amount !== row.amount)) return "amount";
  if (status.status === "reversed" && status.finalAmount === undefined) return "unconfirmed_reversal";
  if (status.status === "reversed" && status.finalAmount !== 0) return "partial";
  if (status.status === "success" && status.finalAmount !== undefined && status.finalAmount !== row.amount * 100) return "partial";
  return null;
};

const mayApply = (status: InvoiceStatusResponse, snapshot: PlacementInvoiceSnapshot, observed?: PlacementInvoiceSnapshot): boolean => {
  const { row, payment } = snapshot;
  if (row.status === "reversed") return false;
  const financial = status.status === "success" || status.status === "reversed";
  if ((row.status === "success" || payment) && !financial) return false;
  // Тільки актуальна відповідь GET може виправити старий рядок із зарахуванням і суперечливим статусом.
  if (payment && row.status !== "success") return Boolean(observed && sameSnapshot(snapshot, observed));
  const recentStatus = timestamp(status.modifiedDate);
  const storedStatus = timestamp(row.modifiedDate);
  const closesUnfinished = UNFINISHED.includes(row.status) && (status.status === "failure" || status.status === "expired");
  if (row.modifiedDate === null || recentStatus > storedStatus) return true;
  if (recentStatus === storedStatus && (financial || closesUnfinished)) return status.status !== row.status || (status.status === "success" && !payment);
  return false;
};

const applySnapshot = async (status: InvoiceStatusResponse, snapshot: PlacementInvoiceSnapshot, now: number): Promise<AppliedInvoice | null> => {
  const db = getDb();
  const { row, payment } = snapshot;
  const eligible = and(
    eq(placementInvoices.id, row.id), eq(placementInvoices.status, row.status), eq(placementInvoices.updatedAt, row.updatedAt),
    row.modifiedDate === null ? isNull(placementInvoices.modifiedDate) : eq(placementInvoices.modifiedDate, row.modifiedDate),
  );
  const update = db.update(placementInvoices).set({ status: status.status, modifiedDate: status.modifiedDate, updatedAt: Math.max(now, row.updatedAt + 1) })
    .where(eligible).returning({ id: placementInvoices.id });
  const result = { credited: false, userId: row.userId, amount: row.amount };
  const paymentId = paymentIdOf(row.invoiceId);
  if (status.status === "reversed" && payment) {
    const refundable = db.select({ id: placementInvoices.id }).from(placementInvoices).where(eligible);
    const compensation = db.select({ id: payments.id }).from(payments).where(and(
      eq(payments.userId, row.userId), gte(payments.createdAt, payment.createdAt), lt(payments.amount, 0), sql`substr(${payments.id}, 1, 7) = 'refund_'`,
    ));
    const refund = db.delete(payments).where(and(
      eq(payments.id, paymentId), eq(payments.userId, row.userId), eq(payments.amount, row.amount), eq(payments.createdAt, payment.createdAt),
      exists(refundable), notExists(compensation),
    )).returning({ id: payments.id });
    const [removed, updated] = await db.batch([refund, update]);
    if (!updated.length) return null;
    if (removed.length) return { ...result, reversed: true };
    logPlacementStatusConflict(row, "manual_refund");
    return result;
  }
  if (status.status !== "success" || payment) return (await update).length ? result : null;
  const tierAfter = await tierAfterPayment(row.userId, row.amount);
  const insert = db.insert(payments).select(db.select({
    id: sql<string>`${paymentId}`.as("id"), userId: placementInvoices.userId, amount: placementInvoices.amount,
    tierAfter: sql<number>`${tierAfter}`.as("tier_after"), createdAt: nextPlacementLedgerTime(row.userId, now).as("created_at"),
  }).from(placementInvoices).where(eligible)).onConflictDoNothing().returning({ id: payments.id });
  const [inserted, updated] = await db.batch([insert, update]);
  return updated.length ? { ...result, credited: inserted.length > 0 } : null;
};

/** Підписаний вебхук і статус із банку застосовують однакові переходи; лише GET може виправити старе розходження. */
export const applyInvoiceStatus = async (status: InvoiceStatusResponse, now = Date.now(), observed?: PlacementInvoiceSnapshot): Promise<AppliedInvoice | null> => {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const snapshot = await readSnapshot(status.invoiceId);
    if (!snapshot) return null;
    const { row, payment } = snapshot;
    const result = { credited: false, userId: row.userId, amount: row.amount };
    const invalid = invalidPlacementBankStatus(status, snapshot);
    if (invalid) {
      logPlacementStatusConflict(row, invalid);
      return result;
    }
    if (!mayApply(status, snapshot, observed)) {
      if (observed && payment && row.status !== "success" && row.status !== "reversed") logPlacementStatusConflict(row, "state");
      return result;
    }
    const applied = await applySnapshot(status, snapshot, now);
    if (applied) return applied;
  }
  throw new Error("Не вдалося оновити стан рахунку розміщення після одночасної зміни");
};
