// POST /api/deals/:id {action, stageId?, as?} — дія з угодою. Замовник:
// claim_paid («я оплатив» після прямого переказу), release (прийняти роботу й виплатити),
// dispute (спір), cancel (скасувати пропозицію). Оплата безпечної угоди йде окремо: POST /api/deals/:id/pay.
// У безпечній угоді release лише записує намір, а «виплачено» ставить банк (lib/server/deal-money.ts).

import { problem, readJson } from "@/lib/api/problem";
import { checkDelivery } from "@/lib/deals/dispute-aids";
import { releaseNeedsCode } from "@/lib/deals/limits";
import { currentStage } from "@/lib/deals/machine";
import { legalGate, riskGate } from "@/lib/server/legal-gate";
import { permissionGate } from "@/lib/server/permissions";
import { feeAcceptGate } from "@/lib/server/fee-gate";
import { verifyReleaseCode } from "@/lib/server/release-code";
import { settleMessage, settleStage } from "@/lib/server/deal-money";
import { actAsPerformer, actOnDeal, claimDirectPayment, deliverStage, getDealForOwner, ownerOfDeal } from "@/lib/server/deal-repo";
import { dealSnapshotMethods } from "@/lib/server/requisites-repo";
import { isPaymentMethod, METHOD_LABEL, type PaymentMethod } from "@/lib/deals/requisites";
import { pushUser, userOfPerformer } from "@/lib/server/realtime";
import type { Deal, DealAction, PerformerAction } from "@/lib/deals/types";
import { EVENTS } from "@/lib/telemetry/events";
import { serverEvent } from "@/lib/telemetry/log";
import { notifyLater } from "@/lib/server/notify";
import { addSystemMessage } from "@/lib/server/chat-repo";
import { dealNotice } from "@/lib/telegram/notices";
import { route } from "@/lib/server/route";
import { logPaymentIssue, paymentFailureResponse } from "@/lib/server/payment-failure-log";

const ACTIONS: DealAction[] = ["fund", "claim_paid", "release", "dispute", "cancel", "accept", "decline"];
/** Способи оплати «Я оплатив(ла)», що йдуть криптою. */
const CRYPTO_VIA = ["usdt", "wallet", "binance"];
const PERFORMER_ACTIONS: PerformerAction[] = ["accept", "decline", "confirm_paid", "deliver", "withdraw"];

/** Рядки стрічки розмови за дією з угодою. */
const PERFORMER_LINE: Record<PerformerAction, (number: string) => string> = {
  accept: (n) => `Виконавець прийняв угоду ${n}`,
  decline: (n) => `Виконавець відхилив угоду ${n}`,
  confirm_paid: (n) => `Виконавець підтвердив оплату за угодою ${n}`,
  deliver: (n) => `Виконавець здав етап за угодою ${n}`,
  withdraw: (n) => `Виконавець відкликав умови ${n}`,
};
const OWNER_LINE: Record<DealAction, (number: string) => string> = {
  fund: (n) => `Кошти за угодою ${n} заморожено`,
  claim_paid: (n) => `Замовник позначив оплату за угодою ${n}`,
  release: (n) => `Замовник прийняв роботу за угодою ${n}`,
  dispute: (n) => `Відкрито спір за угодою ${n}`,
  cancel: (n) => `Угоду ${n} скасовано`,
  accept: (n) => `Замовник прийняв умови ${n}`,
  decline: (n) => `Замовник відхилив умови ${n}`,
};

/** Для позначок оплати час останньої з них: позначка, поставлена знову після скасування, сповіщає ще раз. */
const markEvent = (deal: Deal, action: DealAction | PerformerAction): string | undefined =>
  action === "claim_paid" || action === "confirm_paid" ? deal.stages.flatMap((stage) => [stage.claimedAt, stage.fundedAt].filter((at) => at !== undefined)).sort().at(-1) : undefined;

/**
 * Приймання етапу від 10 000 ₴ у безпечній угоді потребує коду з пошти замовника. Повертає відповідь-відмову або null.
 * Код перевіряємо лише коли етап справді можна прийняти, щоб помилковий запит не спалював чинний код.
 */
const releaseCodeGate = async (input: { userId: string; dealId: string; stageId?: string; code: unknown }): Promise<Response | null> => {
  const deal = await getDealForOwner(input.dealId, input.userId);
  const stage = deal?.stages.find((item) => item.id === (input.stageId ?? currentStage(deal)?.id));
  if (!deal || deal.method !== "safe" || stage?.status !== "delivered" || !releaseNeedsCode(stage.amount)) return null;
  if (input.code === undefined || input.code === "") return problem(403, "Потрібен код з пошти", "Для виплати від 10 000 ₴ введіть код, який ми надіслали на вашу пошту.", "/problems/release-code-required");
  const outcome = await verifyReleaseCode({ userId: input.userId, dealId: deal.id, stageId: stage.id }, input.code);
  if (outcome === "ok") return null;
  return problem(403, "Невірний код", outcome === "wrong" ? "Невірний код. Перевірте лист і спробуйте ще раз." : "Код недійсний або застарів. Запросіть новий.", "/problems/release-code-invalid");
};

/**
 * «Я оплатив(ла)»: спосіб оплати має бути одним із дозволених і лише зі знімка реквізитів угоди. Знімок порожній
 * (виконавець нічого не вказав, домовилися в чаті): спосіб не потрібен. Повертає спосіб, відмову або null (угоди немає).
 */
const claimVia = async (input: { userId: string; dealId: string; via: unknown }): Promise<PaymentMethod | undefined | Response | null> => {
  const deal = await getDealForOwner(input.dealId, input.userId);
  if (!deal) return null;
  // Другим способам угоди «Я оплатив(ла)» не підходить: відмову дасть машина стану.
  if (deal.method !== "direct") return undefined;
  if (input.via !== undefined && !isPaymentMethod(input.via)) return problem(400, "Невідомий спосіб оплати");
  const methods = await dealSnapshotMethods(input.dealId);
  if (input.via === undefined) return methods.length > 0 ? problem(400, "Оберіть спосіб оплати", "Вкажіть, яким способом ви заплатили.") : undefined;
  if (methods.includes(input.via)) return input.via;
  logPaymentIssue("direct_payment_claim_failed", { id: deal.id, userId: input.userId }, { status: 409, code: "claim_rejected" });
  return problem(409, "Цього способу немає в угоді", "Виконавець не вказав такий спосіб оплати для цієї угоди.");
};

export const POST = route<"user", undefined, { id: string }>({ auth: "user", rate: "dealAction" }, async ({ request, user, params }) => {
  const body = await readJson(request);
  // as: "performer" — дія виконавця (прийняти, підтвердити оплату, здати етап).
  if (body?.as === "performer") {
    const performerAction = PERFORMER_ACTIONS.find((item) => item === body?.action);
    if (!performerAction) return problem(400, "Невідома дія");
    // Угоду приймають лише з чинними умовами й коли жодна сторона не прострочила комісію.
    if (performerAction === "accept") {
      const refused = (await legalGate(user.id)) ?? (await feeAcceptGate(user, params.id, "performer"));
      if (refused) return refused;
    }
    const stageId = typeof body?.stageId === "string" ? body.stageId : undefined;
    const dealId = params.id;
    // Результат (пояснення, посилання) прикладається лише до «здати етап»; у інших діях ці поля ігноруємо.
    const delivery = performerAction === "deliver" ? checkDelivery(body?.deliveryText, body?.deliveryLink) : null;
    if (delivery && !delivery.ok) return problem(400, "Результат не прийнято", delivery.error);
    const done = delivery ? await deliverStage({ performerUserId: user.id, dealId, stageId, delivery: delivery.value }) : await actAsPerformer(user.id, dealId, performerAction, stageId)
      .catch((error: unknown) => {
        if (performerAction !== "confirm_paid") throw error;
        return paymentFailureResponse("direct_payment_claim_failed", { id: null, userId: user.id }, error);
      });
    if (done instanceof Response) return done;
    if (done === null) return problem(404, "Угоду не знайдено");
    if (typeof done === "string") {
      if (performerAction === "confirm_paid") logPaymentIssue("direct_payment_claim_failed", { id: dealId, userId: user.id }, { status: 409, code: "claim_rejected" });
      return problem(409, "Дію не виконано", done);
    }
    // Прийняв, підтвердив оплату чи здав роботу: кроки угоди, за якими видно, куди рухається воронка угоди.
    if (performerAction === "accept") serverEvent(EVENTS.dealAccepted, { deal_id: done.id, kind: done.method }, user.id, "/api/deals/action");
    if (performerAction === "confirm_paid") serverEvent(EVENTS.dealPaid, { deal_id: done.id, kind: done.method }, user.id, "/api/deals/action");
    if (done.status === "completed") serverEvent(EVENTS.dealCompleted, { deal_id: done.id, kind: done.method }, user.id, "/api/deals/action");
    const owner = await ownerOfDeal(done.id);
    if (owner) await addSystemMessage(owner, user.id, PERFORMER_LINE[performerAction](done.number), done.id);
    notifyLater(owner, dealNotice({ dealId: done.id, action: performerAction, event: markEvent(done, performerAction) }));
    pushUser(owner, { t: "deal", requestId: done.requestId });
    return Response.json({ deal: done });
  }
  const action = ACTIONS.find((item) => item === body?.action);
  if (!action) return problem(400, "Невідома дія");
  const stageId = typeof body?.stageId === "string" ? body.stageId : undefined;
  const dealId = params.id;
  // Гроші: заморозити, позначити оплату, прийняти умови. Оплата криптою (USDT, гаманець, Binance) потребує ще й ризику.
  if (action === "fund" || action === "claim_paid" || action === "accept") {
    const legal = await legalGate(user.id);
    if (legal) return legal;
  }
  // Замовник приймає умови угоди, лише підтвердивши телефон і коли жодна сторона не прострочила комісію.
  if (action === "accept") {
    const refused = (await feeAcceptGate(user, dealId, "customer")) ?? (await permissionGate(user, "deal.accept"));
    if (refused) return refused;
  }
  if (action === "claim_paid" && CRYPTO_VIA.some((item) => item === body?.via)) {
    const risk = await riskGate(user.id);
    if (risk) return risk;
  }
  if (action === "release") {
    const refused = await releaseCodeGate({ userId: user.id, dealId, stageId, code: body?.code });
    if (refused) return refused;
  }
  let via: PaymentMethod | undefined;
  if (action === "claim_paid") {
    const checked = await claimVia({ userId: user.id, dealId, via: body?.via })
      .catch((error: unknown) => paymentFailureResponse("direct_payment_claim_failed", { id: null, userId: user.id }, error));
    if (checked === null) return problem(404, "Угоду не знайдено");
    if (checked instanceof Response) return checked;
    via = checked;
  }
  const accepted = action === "claim_paid"
    ? await claimDirectPayment({ userId: user.id, dealId, stageId, via })
      .catch((error: unknown) => paymentFailureResponse("direct_payment_claim_failed", { id: dealId, userId: user.id }, error))
    : await actOnDeal(user.id, dealId, action, stageId);
  if (accepted instanceof Response) return accepted;
  if (accepted === null) return problem(404, "Угоду не знайдено");
  if (typeof accepted === "string") {
    if (action === "claim_paid") logPaymentIssue("direct_payment_claim_failed", { id: dealId, userId: user.id }, { status: 409, code: "claim_rejected" });
    return problem(409, "Дію не виконано", accepted);
  }
  // Приймання безпечної угоди: намір вже записано (releasing), тепер просимо банк. Підсумок «виплачено» поставить сам банк.
  let result = accepted;
  const paying = action === "release" && accepted.method === "safe" ? accepted.stages.find((item) => item.status === "releasing") : undefined;
  if (paying) {
    const outcome = await settleStage(dealId, paying.id);
    result = (await getDealForOwner(dealId, user.id)) ?? accepted;
    const message = settleMessage(outcome);
    if (message?.status === 409) return problem(409, "Банк не виконав виплату", message.detail);
  }
  if (action === "claim_paid") serverEvent(EVENTS.dealPaid, { deal_id: result.id, kind: result.method }, user.id, "/api/deals/action");
  if (result.status === "completed") serverEvent(EVENTS.dealCompleted, { deal_id: result.id, kind: result.method }, user.id, "/api/deals/action");
  const performerUser = userOfPerformer(result.performer.id);
  const line = OWNER_LINE[action](result.number) + (via ? ` (${METHOD_LABEL[via]})` : "");
  if (performerUser) await addSystemMessage(user.id, performerUser, line, result.id);
  notifyLater(userOfPerformer(result.performer.id), dealNotice({ dealId: result.id, action: action === "accept" || action === "decline" ? `owner_${action}` : action, event: markEvent(result, action) }));
  pushUser(userOfPerformer(result.performer.id), { t: "deal", requestId: result.requestId });
  return Response.json({ deal: result });
});
