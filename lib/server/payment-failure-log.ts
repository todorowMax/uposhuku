import { eq } from "drizzle-orm";
import { problem } from "@/lib/api/problem";
import { deals } from "@/db/schema";
import { MonobankError } from "@/lib/monobank/client";
import { logServer } from "@/lib/telemetry/log";
import { AuthError } from "./auth";
import { getDb } from "./db";
import { SecretBoxUnavailableError } from "./secret-box";

type PaymentEvent =
  | "fee_invoice_failed" | "fee_invoice_check_failed" | "fee_invoice_close_failed"
  | "fee_invoice_gone" | "fee_invoice_persist_failed" | "fee_partial_reversal"
  | "fee_reconcile_failed" | "fee_webhook_failed" | "fee_accrual_failed"
  | "deal_invoice_failed" | "deal_invoice_check_failed" | "deal_receiver_check_failed"
  | "deal_payment_config_unavailable" | "deal_payment_request_failed" | "deal_webhook_failed"
  | "deal_money_anomaly" | "deal_money_call_failed" | "deal_money_status_failed"
  | "deal_sweep_reconcile_failed" | "deal_sweep_failed"
  | "crypto_proof_failed" | "wallet_payment_failed" | "escrow_sync_failed" | "escrow_terms_failed"
  | "escrow_details_failed" | "escrow_resolution_failed" | "escrow_sweep_failed"
  | "direct_payment_claim_failed" | "direct_payment_receipt_failed" | "direct_payment_requisites_failed";

type Operation = { id: string | null; userId: string | null };

const warningEvents = new Set<PaymentEvent>(["fee_invoice_check_failed", "fee_invoice_gone", "deal_invoice_check_failed", "deal_money_status_failed"]);

type PaymentIssue = {
  status: 409 | 500 | 503;
  code: "rpc_unavailable" | "requisites_unavailable" | "proof_rejected" | "claim_rejected" | "receipt_rejected"
    | "sync_rejected" | "config_unavailable" | "unexpected";
};

const recordPaymentFailure = (event: PaymentEvent, operation: Operation, issue: { status: number | null; code: string | null; level: "warn" | "error" }) => {
  logServer({
    level: issue.level,
    event,
    message: "Не вдалося виконати платіжну операцію",
    userId: operation.userId,
    detail: { operationId: operation.id, status: issue.status, code: issue.code },
  });
};

/** Тип і HTTP-статус достатні для діагностики. Провайдер може повернути довільний текст навіть у полі коду. */
export const logPaymentFailure = (event: PaymentEvent, operation: Operation, error?: unknown): void => {
  const bank = error instanceof MonobankError;
  const status = bank && Number.isInteger(error.status) && error.status >= 400 && error.status <= 599 ? error.status : null;
  recordPaymentFailure(event, operation, { status, code: bank ? "bank_http" : null, level: warningEvents.has(event) ? "warn" : "error" });
};

export const logPaymentIssue = (event: PaymentEvent, operation: Operation, issue: PaymentIssue): void => {
  recordPaymentFailure(event, operation, { ...issue, level: issue.status === 500 ? "error" : "warn" });
};

/** Та сама зовнішня відповідь, що в failure(), без тексту або стека винятку платіжного коду. */
export const paymentFailureResponse = (event: PaymentEvent, operation: Operation, error: unknown): Response => {
  if (error instanceof AuthError) return problem(error.status, error.title, error.detail, error.type);
  logPaymentIssue(event, operation, { status: 500, code: error instanceof SecretBoxUnavailableError ? "requisites_unavailable" : "unexpected" });
  return problem(500, "Щось пішло не так", "Спробуйте ще раз трохи згодом.");
};

/** Збій читання власника не має змінювати підсумок платіжної операції. */
const operationOfDeal = async (operation: { id: string | null; dealId: string }): Promise<Operation> => {
  const userId = await Promise.resolve().then(async () => {
    const [row] = await getDb().select({ userId: deals.ownerUserId }).from(deals).where(eq(deals.id, operation.dealId)).limit(1);
    return row?.userId ?? null;
  }).catch(() => null);
  return { id: operation.id, userId };
};

export const logDealPaymentFailure = async (event: PaymentEvent, operation: { id: string | null; dealId: string }, error?: unknown): Promise<void> =>
  logPaymentFailure(event, await operationOfDeal(operation), error);

export const logDealPaymentIssue = async (event: PaymentEvent, operation: { id: string | null; dealId: string }, issue: PaymentIssue): Promise<void> =>
  logPaymentIssue(event, await operationOfDeal(operation), issue);
