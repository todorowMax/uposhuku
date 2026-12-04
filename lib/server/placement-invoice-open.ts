import { removeInvoice } from "@/lib/monobank/client";
import { releaseAttempt, takeAttempt } from "./attempts";
import { getDb } from "./db";
import { expireUnpaidPlacementInvoice, placementInvoicesToCheck } from "./placement-invoice-create-repo";
import { getPlacementInvoice, RECHECK_PLACEMENT_FAILURES, type PlacementInvoice } from "./placement-invoice-repo";
import { logPlacementBankFailure } from "./placement-payment-log";
import { syncPlacementInvoice } from "./placement-reconcile";

const LOCK_MS = 3 * 60_000;
const CHECKOUT_GRACE_MS = 2 * 60_000;

export const withPlacementInvoiceLock = async <T>(userId: string, run: () => Promise<T>) => {
  const db = getDb();
  const lock = await takeAttempt(db, { key: "placementInvoiceLock:" + userId, kind: "rate", max: 1, windowMs: LOCK_MS });
  if (lock === null) return null;
  try {
    return await run();
  } finally {
    await releaseAttempt(db, lock);
  }
};

type Preflight = "clear" | "pending" | "paid" | "unavailable";

const settled = (invoice: PlacementInvoice | null, contradictory: boolean): Preflight | null => {
  if (!invoice) return "unavailable";
  if (invoice.status === "success") return "paid";
  if (invoice.status === "reversed") return "clear";
  if (RECHECK_PLACEMENT_FAILURES.some((failure) => failure === invoice.status)) return contradictory ? "pending" : "clear";
  return invoice.status === "created" ? null : "pending";
};

export const closePreviousPlacementInvoice = async (invoice: PlacementInvoice): Promise<Preflight> => {
  if (invoice.status === "creating") return "pending";
  const contradictory = RECHECK_PLACEMENT_FAILURES.some((failure) => failure === invoice.status);
  const load = () => getPlacementInvoice(invoice.id, invoice.userId);
  const synced = await syncPlacementInvoice(invoice, "owner");
  if (synced === "error") return "unavailable";
  const outcome = settled(await load(), contradictory);
  if (outcome) return outcome;
  if (synced !== "created" || Date.now() - invoice.createdAt < CHECKOUT_GRACE_MS) return "pending";
  try {
    await removeInvoice(invoice.invoiceId);
  } catch (error) {
    logPlacementBankFailure("placement_invoice_check_failed", invoice, error);
    if (await syncPlacementInvoice(invoice, "owner") === "error") return "unavailable";
    return settled(await load(), contradictory) ?? "unavailable";
  }
  await expireUnpaidPlacementInvoice(invoice);
  return settled(await load(), contradictory) ?? "unavailable";
};

export const checkPreviousPlacementInvoices = async (userId: string): Promise<Preflight> => {
  for (const invoice of await placementInvoicesToCheck(userId)) {
    const outcome = await closePreviousPlacementInvoice(invoice);
    if (outcome !== "clear") return outcome;
  }
  return "clear";
};
