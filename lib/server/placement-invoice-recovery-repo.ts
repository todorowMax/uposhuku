import { and, desc, eq, sql } from "drizzle-orm";
import { placementInvoiceRecoveries, placementInvoices } from "@/db/schema";
import type { InvoiceStatusResponse } from "@/lib/monobank/client";
import { getDb } from "./db";
import { toInvoice, type PlacementInvoice } from "./placement-invoice-repo";

const reserved = (id: string) => and(eq(placementInvoices.invoiceId, "pending:" + id), eq(placementInvoices.status, "creating"));

export const listPlacementInvoiceReserves = async () => getDb().select({
  id: placementInvoices.id, amount: placementInvoices.amount, createdAt: placementInvoices.createdAt,
}).from(placementInvoices)
  .where(and(eq(placementInvoices.status, "creating"), sql`${placementInvoices.invoiceId} = 'pending:' || ${placementInvoices.id}`))
  .orderBy(desc(placementInvoices.createdAt), desc(placementInvoices.id)).limit(20);

export const readPlacementInvoiceRecovery = async (id: string) => {
  const [found] = await getDb().select({
    invoice: placementInvoices, audit: placementInvoiceRecoveries,
  }).from(placementInvoices)
    .leftJoin(placementInvoiceRecoveries, eq(placementInvoiceRecoveries.invoiceLocalId, placementInvoices.id))
    .where(eq(placementInvoices.id, id)).limit(1);
  return found ? { invoice: toInvoice(found.invoice), audit: found.audit } : null;
};

/** Обидва записи мають той самий CAS і виконуються в одній транзакції D1. */
export const attachPlacementInvoiceWithAudit = async (
  operation: PlacementInvoice,
  bank: Pick<InvoiceStatusResponse, "invoiceId" | "status">,
  adminUserId: string,
) => {
  const db = getDb();
  const checkedAt = Date.now();
  const eligible = and(
    eq(placementInvoices.id, operation.id), reserved(operation.id),
    eq(placementInvoices.userId, operation.userId), eq(placementInvoices.amount, operation.amount),
    sql`not exists (select 1 from placement_invoices as used where used.invoice_id = ${bank.invoiceId})`,
  );
  const audit = db.insert(placementInvoiceRecoveries).select(db.select({
    invoiceLocalId: placementInvoices.id,
    adminUserId: sql<string>`${adminUserId}`.as("admin_user_id"),
    userId: placementInvoices.userId,
    bankStatus: sql<string>`${bank.status}`.as("bank_status"),
    checkedAt: sql<number>`${checkedAt}`.as("checked_at"),
  }).from(placementInvoices).where(eligible));
  const attach = db.update(placementInvoices).set({ invoiceId: bank.invoiceId, status: "created", updatedAt: checkedAt })
    .where(eligible).returning({ id: placementInvoices.id });
  const [, attached] = await db.batch([audit, attach]);
  return attached.length > 0;
};
