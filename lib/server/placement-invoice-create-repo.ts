import { and, desc, eq, exists, inArray, or, sql } from "drizzle-orm";
import { payments, placementInvoices } from "@/db/schema";
import { getDb } from "./db";
import { PENDING_PLACEMENT_STATUSES, RECHECK_PLACEMENT_FAILURES, toInvoice, type NewPlacementInvoice, type PlacementInvoice } from "./placement-invoice-repo";
import { placementQuoteStamp } from "./placement-quote-repo";

const reservedInvoiceId = (id: string) => "pending:" + id;
const OPEN = ["creating", "created", ...PENDING_PLACEMENT_STATUSES];
const PREFLIGHT_LIMIT = 3;

const conflicts = (db: ReturnType<typeof getDb>, userId: string) => and(eq(placementInvoices.userId, userId), or(
  inArray(placementInvoices.status, OPEN),
  and(
    inArray(placementInvoices.status, RECHECK_PLACEMENT_FAILURES),
    exists(db.select({ id: payments.id }).from(payments).where(and(
      eq(payments.id, sql`'pay_mono_' || ${placementInvoices.invoiceId}`), eq(payments.userId, placementInvoices.userId), eq(payments.amount, placementInvoices.amount),
    ))),
  ),
));

export const placementInvoicesToCheck = async (userId: string): Promise<PlacementInvoice[]> => {
  const db = getDb();
  const rows = await db.select().from(placementInvoices).where(conflicts(db, userId))
    .orderBy(desc(placementInvoices.createdAt), desc(placementInvoices.id)).limit(PREFLIGHT_LIMIT);
  return rows.map(toInvoice);
};

export const reservePlacementInvoice = async (input: Omit<NewPlacementInvoice, "invoiceId"> & { quoteStamp?: string }) => {
  const db = getDb();
  const { id, userId, amount, offerVersion, offerAcceptedAt, quoteStamp } = input;
  const now = Date.now();
  const rows = await db.all<{ id: string }>(sql`
    insert into placement_invoices (id, user_id, invoice_id, amount, status, offer_version, offer_accepted_at, created_at, updated_at)
    select ${id}, ${userId}, ${reservedInvoiceId(id)}, ${amount}, 'creating', ${offerVersion}, ${offerAcceptedAt}, ${now}, ${now}
    where not exists (${db.select({ id: placementInvoices.id }).from(placementInvoices).where(conflicts(db, userId)).getSQL()})
    ${quoteStamp === undefined ? sql`` : sql`and (${placementQuoteStamp(userId)}) = ${quoteStamp}`}
    returning id
  `);
  return rows.length > 0;
};

export const findReservedPlacementInvoice = async (reference: string): Promise<PlacementInvoice | null> => {
  if (!/^pin_[a-f0-9]{8}$/i.test(reference)) return null;
  const [row] = await getDb().select().from(placementInvoices)
    .where(and(eq(placementInvoices.id, reference), eq(placementInvoices.invoiceId, reservedInvoiceId(reference)), eq(placementInvoices.status, "creating")))
    .limit(1);
  return row ? toInvoice(row) : null;
};

export const attachPlacementInvoice = async (id: string, bankInvoiceId: string) => {
  if (bankInvoiceId.startsWith("pending:")) return false;
  const db = getDb();
  const updated = await db.update(placementInvoices).set({ invoiceId: bankInvoiceId, status: "created", updatedAt: Date.now() })
    .where(and(eq(placementInvoices.id, id), eq(placementInvoices.invoiceId, reservedInvoiceId(id)), eq(placementInvoices.status, "creating")))
    .returning({ id: placementInvoices.id });
  if (updated.length) return true;
  const [same] = await db.select({ id: placementInvoices.id }).from(placementInvoices)
    .where(and(eq(placementInvoices.id, id), eq(placementInvoices.invoiceId, bankInvoiceId))).limit(1);
  return Boolean(same);
};

export const expireUnpaidPlacementInvoice = ({ id, invoiceId }: PlacementInvoice) =>
  getDb().update(placementInvoices).set({ status: "expired", updatedAt: Date.now() })
    .where(and(eq(placementInvoices.id, id), eq(placementInvoices.invoiceId, invoiceId), eq(placementInvoices.status, "created")));

export const closeRejectedPlacementReservation = (id: string) => getDb().update(placementInvoices)
  .set({ status: "failure", updatedAt: Date.now() })
  .where(and(eq(placementInvoices.id, id), eq(placementInvoices.invoiceId, reservedInvoiceId(id)), eq(placementInvoices.status, "creating")));
