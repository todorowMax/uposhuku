import { and, eq, exists, gte, inArray, lte, or, sql } from "drizzle-orm";
import { payments, placementInvoices } from "@/db/schema";
import { getPlacementInvoiceStatus } from "@/lib/monobank/client";
import { getDb } from "./db";
import { readVar } from "./env";
import { applyInvoiceStatus, getPlacementInvoiceSnapshot, invalidPlacementBankStatus, PENDING_PLACEMENT_STATUSES, RECHECK_PLACEMENT_FAILURES, toInvoice, type PlacementInvoice } from "./placement-invoice-repo";
import { announcePlacementPaid } from "./placement-paid";
import { logPlacementBankFailure, logPlacementStatusConflict } from "./placement-payment-log";
import { pushGlobal } from "./realtime";

const MIN_AGE_MS = 2 * 60_000;
const CREATED_MAX_AGE_MS = 48 * 60 * 60_000;
const BATCH_SIZE = 5;

export const syncPlacementInvoice = async (invoice: PlacementInvoice, channel: "owner" | "tick", now = Date.now()) => {
  const snapshot = await getPlacementInvoiceSnapshot(invoice);
  if (!snapshot || snapshot.row.status === "creating") return "unchanged";
  const { row, payment } = snapshot;
  const reportedFailure = RECHECK_PLACEMENT_FAILURES.some((status) => status === row.status);
  if (reportedFailure && (payment?.userId !== row.userId || payment.amount !== row.amount)) return "unchanged";
  const answer = await getPlacementInvoiceStatus(invoice.invoiceId).then((status) => ({ status }), (failed: unknown) => ({ failed }));
  if ("failed" in answer) {
    logPlacementBankFailure("placement_invoice_check_failed", invoice, answer.failed);
    return "error";
  }
  if (answer.status.invoiceId !== invoice.invoiceId) {
    logPlacementStatusConflict(invoice, "identity");
    return "error";
  }
  const invalid = invalidPlacementBankStatus(answer.status, snapshot);
  if (invalid) {
    logPlacementStatusConflict(invoice, invalid);
    return "error";
  }
  const applied = await applyInvoiceStatus(answer.status, now, snapshot);
  if (applied?.credited) {
    await announcePlacementPaid(applied.userId, applied.amount, channel === "owner" ? "/api/placement/invoices" : "/api/internal/tick");
    return "credited";
  }
  if (applied?.reversed) pushGlobal({ t: "map" });
  return answer.status.status === "created" ? "created" : "unchanged";
};

export const reconcilePlacementInvoices = async (now = Date.now()) => {
  const report = { checked: 0, credited: 0, errors: 0 };
  if (!readVar("MONOBANK_TOKEN")) return report;
  const db = getDb();
  const paidFailed = and(
    inArray(placementInvoices.status, RECHECK_PLACEMENT_FAILURES),
    exists(db.select({ id: payments.id }).from(payments).where(and(
      eq(payments.id, sql`'pay_mono_' || ${placementInvoices.invoiceId}`),
      eq(payments.userId, placementInvoices.userId), eq(payments.amount, placementInvoices.amount),
    ))),
  );
  const rows = await db.select().from(placementInvoices).where(and(
    lte(placementInvoices.createdAt, now - MIN_AGE_MS),
    or(paidFailed, inArray(placementInvoices.status, PENDING_PLACEMENT_STATUSES), and(
      eq(placementInvoices.status, "created"), gte(placementInvoices.updatedAt, now - CREATED_MAX_AGE_MS),
    )),
  )).orderBy(sql`random()`).limit(BATCH_SIZE);
  const outcomes = await Promise.all(rows.map(async (row) => {
    try {
      return await syncPlacementInvoice(toInvoice(row), "tick", now);
    } catch (error) {
      logPlacementBankFailure("placement_invoice_check_failed", row, error);
      return "error";
    }
  }));
  return {
    checked: outcomes.length,
    credited: outcomes.filter((outcome) => outcome === "credited").length,
    errors: outcomes.filter((outcome) => outcome === "error").length,
  };
};
