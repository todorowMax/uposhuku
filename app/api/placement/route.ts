// /api/placement — розміщення на карті поточної людини.
// GET — оплати, рівень, рахунок в обробці й версія оферти; POST {amount, offerVersion} — створити рахунок у Monobank
// і повернути посилання на оплату. Рівень змінює підтверджений статус Monobank.

import { problem, readJson } from "@/lib/api/problem";
import { LEGAL_VERSIONS } from "@/lib/legal/config";
import { createInvoice, MonobankError } from "@/lib/monobank/client";
import { MAX_PAYMENT, MIN_PAYMENT, MIN_TOP_UP, minPaymentFor, type PaidTier } from "@/lib/placement/pricing";
import { getSessionUser } from "@/lib/server/auth";
import { legalGate } from "@/lib/server/legal-gate";
import { readVar, siteUrl } from "@/lib/server/env";
import { getPendingPlacementInvoice, getPlacementInvoice, newPlacementInvoiceId } from "@/lib/server/placement-invoice-repo";
import { getPlacement } from "@/lib/server/placement-repo";
import { logPlacementBankFailure, logPlacementStatusConflict } from "@/lib/server/placement-payment-log";
import { checkPreviousPlacementInvoices, withPlacementInvoiceLock } from "@/lib/server/placement-invoice-open";
import { attachPlacementInvoice, closeRejectedPlacementReservation, reservePlacementInvoice } from "@/lib/server/placement-invoice-create-repo";
import { getPlacementQuote } from "@/lib/server/placement-quote-repo";

export const GET = async () => {
  const user = await getSessionUser();
  if (!user) return problem(401, "Потрібен вхід");
  const [placement, pendingInvoice] = await Promise.all([getPlacement(user.id), getPendingPlacementInvoice(user.id)]);
  return Response.json({ placement, pendingInvoice, offerVersion: LEGAL_VERSIONS.offer }, { headers: { "cache-control": "no-store" } });
};

export const POST = async (request: Request) => {
  const user = await getSessionUser();
  if (!user) return problem(401, "Потрібен вхід");
  const legal = await legalGate(user.id);
  if (legal) return legal;
  const body = await readJson(request);
  const amount = typeof body?.amount === "number" ? Math.round(body.amount) : NaN;
  if (!Number.isFinite(amount) || amount < MIN_TOP_UP || amount > MAX_PAYMENT) {
    return problem(400, "Сума не підходить", `Сума від ${MIN_TOP_UP} до ${MAX_PAYMENT} ₴.`);
  }
  // Перша оплата ставить на карту й не менша за MIN_PAYMENT; доплата від MIN_TOP_UP. Клієнту не віримо, сплачене беремо з бази.
  if (amount < MIN_PAYMENT) {
    const min = minPaymentFor((await getPlacement(user.id)).total);
    if (amount < min) return problem(400, "Сума не підходить", `Мінімальна оплата ${min} ₴.`);
  }
  const offerVersion = body?.offerVersion;
  if (
    typeof offerVersion !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(offerVersion) ||
    new Date(offerVersion).toJSON()?.slice(0, 10) !== offerVersion
  ) {
    return problem(400, "Підтвердьте оферту розміщення", undefined, "about:blank", "placement_offer_required");
  }
  if (offerVersion !== LEGAL_VERSIONS.offer) {
    return problem(409, "Оферта розміщення оновилася", "Прочитайте й підтвердьте чинну оферту.", "about:blank", "placement_offer_changed");
  }
  if (!readVar("MONOBANK_TOKEN")) return problem(503, "Оплата тимчасово недоступна", "Оплата тимчасово недоступна. Спробуйте трохи згодом.");

  const target = body?.targetTier;
  if (target !== undefined && !validTier(target)) return problem(400, "Невідомий рівень розміщення");
  const input = { amount, offerVersion, target, origin: new URL(request.url).origin, userId: user.id };
  return await withPlacementInvoiceLock(user.id, () => openPlacementInvoice(input)) ?? pending();
};

const validTier = (value: unknown): value is PaidTier => typeof value === "number" && Number.isInteger(value) && value >= 2 && value <= 6;

const pending = () => problem(409, "Є відкритий рахунок", "Перевірте його статус перед наступною оплатою.", "about:blank", "placement_invoice_pending");

const changed = () => problem(409, "Сума доплати змінилася", "Оновіть розміщення й перевірте наступну суму.", "about:blank", "placement_quote_changed");

const unavailable = () => problem(
  502, "Не вдалося перевірити рахунок", "Новий рахунок можна створити після перевірки попереднього.", "about:blank", "placement_invoice_unresolved",
);

const openPlacementInvoice = async (input: { amount: number; offerVersion: string; target: PaidTier | undefined; origin: string; userId: string }) => {
  const { amount, offerVersion, target, origin, userId } = input;
  const previous = await checkPreviousPlacementInvoices(userId);
  if (previous === "unavailable") return unavailable();
  if (previous === "paid") return changed();
  if (previous === "pending") return pending();
  const quote = target === undefined ? null : await getPlacementQuote(userId, target);
  if (target !== undefined && quote && (target <= quote.tier || amount < quote.amount)) return changed();

  const id = newPlacementInvoiceId();
  const offerAcceptedAt = Date.now();
  const reserved = await reservePlacementInvoice({ id, userId, amount, offerVersion, offerAcceptedAt, quoteStamp: quote?.stamp }).catch((error: unknown) => {
    // Виняток D1 може містити значення, з яких розраховано котировку.
    logPlacementBankFailure("placement_invoice_failed", { id, userId }, error);
    return null;
  });
  if (reserved === null) return unavailable();
  if (!reserved) {
    if (target !== undefined && (await getPlacementQuote(userId, target)).stamp !== quote?.stamp) return changed();
    return pending();
  }
  return requestBankInvoice({ id, amount, origin, userId });
};

const requestBankInvoice = async ({ id, amount, origin, userId }: { id: string; amount: number; origin: string; userId: string }) => {
  const sum = amount * 100;
  try {
    const invoice = await createInvoice({
      amount: sum,
      hold: false,
      reference: id,
      destination: "Розміщення на карті Findlyfy",
      webHookUrl: origin + "/api/monobank/webhook",
      redirectUrl: origin + "/?placement=" + id,
      timeoutMs: 8_000,
      basketOrder: [{
        name: "Розміщення на карті Findlyfy, " + amount + " ₴", qty: 1, sum, code: "placement",
        icon: siteUrl() + "/monobank/placement.png",
      }],
    });
    if (!(await attachPlacementInvoice(id, invoice.invoiceId))) {
      logPlacementStatusConflict({ id, userId }, "identity");
      return unavailable();
    }
    const current = await getPlacementInvoice(id, userId);
    if (current?.status === "success") return changed();
    if (current?.status !== "created") return pending();
    return Response.json({ id, pageUrl: invoice.pageUrl }, { status: 201 });
  } catch (error) {
    if (error instanceof MonobankError && [400, 403, 405].includes(error.status)) await closeRejectedPlacementReservation(id);
    logPlacementBankFailure("placement_invoice_failed", { id, userId }, error);
    return unavailable();
  }
};
