// lib/server/monobank-events.ts
//
// Розбір події вебхука Monobank за id рахунку. Вебхук один на всі наші рахунки, тож кожен різновид
// рахунку перевіряє, чи рахунок його: спершу розміщення на карті, потім комісія за фактом, потім етап безпечної угоди.
// Додаючи різновид, дописуйте гілку тут.

import { getPlacementInvoiceStatus, type InvoiceStatusResponse } from "@/lib/monobank/client";
import { reconcilePayment } from "./deal-money";
import { pushGlobal } from "./realtime";
import { announcePlacementPaid } from "./placement-paid";
import { applyFeeWebhookStatus } from "./fee-repo";
import { logDealPaymentFailure, logPaymentFailure } from "./payment-failure-log";
import { applyInvoiceStatus, type AppliedInvoice } from "./placement-invoice-repo";
import { placementBankIdentityConflict } from "./placement-bank-confirmation";
import { attachPlacementInvoice, findReservedPlacementInvoice } from "./placement-invoice-create-repo";
import { logPlacementBankFailure, logPlacementStatusConflict } from "./placement-payment-log";
import { adoptInvoice, findPaymentByInvoice, findPaymentByReference, getPayment, type DealPayment } from "./payment-repo";

/**
 * Рахунок етапу безпечної угоди. Тіло вебхука стан не задає: воно лише каже «дивись сюди», а стан
 * береться з відповіді банку на запит статусу. Подія, старіша за вже прийняту, відкидається без запиту.
 * Не знайшли за id рахунку (відповідь про створення загубилась), шукаємо за `reference` і вписуємо id.
 */
const handleDealInvoice = async (status: InvoiceStatusResponse): Promise<boolean> => {
  let payment: DealPayment | null = null;
  try {
    payment = await findPaymentByInvoice("monobank", status.invoiceId);
    if (!payment && status.reference) {
      payment = await findPaymentByReference(status.reference);
      if (payment) {
        await adoptInvoice(payment.id, status.invoiceId);
        payment = await getPayment(payment.id);
      }
    }
    if (!payment) return false;
    if (payment.modifiedDate !== null && status.modifiedDate < payment.modifiedDate) return true;
    await reconcilePayment(payment);
    return true;
  } catch (error) {
    if (payment) await logDealPaymentFailure("deal_webhook_failed", payment, error);
    else logPaymentFailure("deal_webhook_failed", { id: null, userId: null }, error);
    throw new Error("Не вдалося обробити вебхук безпечної угоди");
  }
};

/** Посилання з підписаного вебхука впізнає резерв. Належність звичайному терміналу підтверджує окремий GET. */
const recoverReservedPlacement = async (status: InvoiceStatusResponse): Promise<AppliedInvoice | null> => {
  if (!status.reference) return null;
  const operation = await findReservedPlacementInvoice(status.reference);
  // POST міг прив'язати ID після першого пошуку вебхука й до пошуку резерву.
  if (!operation) return applyInvoiceStatus(status);
  const idle = { credited: false, userId: operation.userId, amount: operation.amount };
  if (status.amount !== operation.amount * 100 || (status.ccy !== undefined && status.ccy !== 980)) {
    logPlacementStatusConflict(operation, "amount");
    return idle;
  }
  let bank: InvoiceStatusResponse;
  try {
    bank = await getPlacementInvoiceStatus(status.invoiceId);
  } catch (error) {
    logPlacementBankFailure("placement_invoice_check_failed", operation, error);
    throw new Error("Не вдалося підтвердити рахунок розміщення в банку");
  }
  const identity = placementBankIdentityConflict(bank, status.invoiceId, operation);
  if (identity) {
    logPlacementStatusConflict(operation, identity);
    return idle;
  }
  if (!(await attachPlacementInvoice(operation.id, bank.invoiceId))) {
    logPlacementStatusConflict(operation, "identity");
    return idle;
  }
  // Для резерву стан іде з актуальної відповіді термінала.
  return applyInvoiceStatus(bank);
};

/** true, якщо рахунок чийсь із наших і подію застосовано; false, якщо рахунок невідомий. */
export const handleInvoiceStatus = async (status: InvoiceStatusResponse): Promise<boolean> => {
  const applied = (await applyInvoiceStatus(status)) ?? await recoverReservedPlacement(status);
  if (applied) {
    if (applied.credited) await announcePlacementPaid(applied.userId, applied.amount, "/api/monobank/webhook");
    if (applied.reversed) pushGlobal({ t: "map" });
    return true;
  }
  // Рахунок комісії за фактом (fee_invoices): оплату в журнал пише лише success. Стоїть перед угодою: рахунок
  // комісії в `deal_payments` не лежить, і гілка угоди його б просто не знайшла.
  if (await applyFeeWebhookStatus(status)) return true;
  return handleDealInvoice(status);
};
