// /api/deals/:id/pay — оплата етапу безпечної угоди через Monobank.
// POST — замовник отримує pageUrl сторінки банку (холд). Активний неоплачений рахунок використовується повторно.
// GET — стан платежу поточного етапу: перепитує банк, доки рахунок не завершено, і віддає угоду. Для повернення з банку на сайт.
// Статус «заморожено» ставить лише підтвердження банку, ніколи ця відповідь.

import { problem } from "@/lib/api/problem";
import { currentStage } from "@/lib/deals/machine";
import { AuthError, getSessionUser } from "@/lib/server/auth";
import { reconcilePayment } from "@/lib/server/deal-money";
import { startStagePayment } from "@/lib/server/deal-pay";
import { getDealForOwner } from "@/lib/server/deal-repo";
import { legalGate } from "@/lib/server/legal-gate";
import { logPaymentFailure } from "@/lib/server/payment-failure-log";
import { activeStagePayment } from "@/lib/server/payment-repo";
import { rateLimited } from "@/lib/server/rate-limit";
import { failure } from "@/lib/server/route";

const NO_STORE = { "cache-control": "no-store" };

export const POST = async (request: Request, { params }: { params: Promise<{ id: string }> }) => {
  const user = await getSessionUser();
  if (!user) return problem(401, "Потрібен вхід");
  try {
    const limited = await rateLimited("dealPay", user.id);
    if (limited) return limited;
    const legal = await legalGate(user.id);
    if (legal) return legal;
    const result = await startStagePayment({ user, dealId: (await params).id, origin: new URL(request.url).origin });
    if (!result.ok) return problem(result.status, result.title, result.detail);
    return Response.json({ pageUrl: result.pageUrl, reused: result.reused }, { status: result.reused ? 200 : 201, headers: NO_STORE });
  } catch (error) {
    if (error instanceof AuthError) return failure(error);
    logPaymentFailure("deal_payment_request_failed", { id: null, userId: user.id }, error);
    return problem(500, "Щось пішло не так", "Спробуйте ще раз трохи згодом.");
  }
};

export const GET = async (_request: Request, { params }: { params: Promise<{ id: string }> }) => {
  const user = await getSessionUser();
  if (!user) return problem(401, "Потрібен вхід");
  let operationId: string | null = null;
  try {
    const dealId = (await params).id;
    const deal = await getDealForOwner(dealId, user.id);
    if (!deal) return problem(404, "Угоду не знайдено");
    const stage = currentStage(deal);
    operationId = stage?.id ?? deal.id;
    const payment = stage ? await activeStagePayment(deal.id, stage.id) : null;
    if (!payment || payment.invoiceId.startsWith("pending:")) return Response.json({ status: null, deal }, { headers: NO_STORE });
    operationId = payment.id;
    try {
      const state = await reconcilePayment(payment);
      return Response.json({ status: state.bank.status, deal: state.deal ?? deal }, { headers: NO_STORE });
    } catch (error) {
      logPaymentFailure("deal_invoice_check_failed", { id: payment.id, userId: user.id }, error);
      // Банк не відповів: віддаємо збережене, клієнт спитає ще раз.
      return Response.json({ status: payment.status, deal }, { headers: NO_STORE });
    }
  } catch (error) {
    if (error instanceof AuthError) return failure(error);
    logPaymentFailure("deal_payment_request_failed", { id: operationId, userId: user.id }, error);
    return problem(500, "Щось пішло не так", "Спробуйте ще раз трохи згодом.");
  }
};
