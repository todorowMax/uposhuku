// POST /api/deals/:id/receipt {stageId, attachmentId} — чек до етапу прямого переказу. Файл замовник спершу
// завантажує в розмову угоди (POST /api/conversations/:id/attachments), тут лише прив'язує його до етапу.
// Лише замовник; чужа угода чи чужий файл дають 404.

import { problem, readJson } from "@/lib/api/problem";
import { getSessionUser } from "@/lib/server/auth";
import { attachReceipt } from "@/lib/server/deal-repo";
import { rateLimited } from "@/lib/server/rate-limit";
import { pushUser, userOfPerformer } from "@/lib/server/realtime";
import { logPaymentIssue, paymentFailureResponse } from "@/lib/server/payment-failure-log";

export const POST = async (request: Request, { params }: { params: Promise<{ id: string }> }) => {
  const operation = { id: null as string | null, userId: null as string | null };
  try {
    const user = await getSessionUser();
    if (!user) return problem(401, "Потрібен вхід");
    operation.userId = user.id;
    const limited = await rateLimited("dealReceipt", user.id);
    if (limited) return limited;
    const body = await readJson(request);
    const dealId = (await params).id;
    const result = await attachReceipt({ userId: user.id, dealId, stageId: body?.stageId, attachmentId: body?.attachmentId });
    if (result === null) return problem(404, "Не знайдено");
    if (typeof result === "string") {
      logPaymentIssue("direct_payment_receipt_failed", { id: dealId, userId: user.id }, { status: 409, code: "receipt_rejected" });
      return problem(409, "Чек не додано", result);
    }
    operation.id = result.id;
    pushUser(userOfPerformer(result.performer.id), { t: "deal", requestId: result.requestId });
    return Response.json({ deal: result }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    return paymentFailureResponse("direct_payment_receipt_failed", operation, error);
  }
};
