import { problem, readJson } from "@/lib/api/problem";
import { getAdmin } from "@/lib/server/admin";
import { checkSecondFactor } from "@/lib/server/admin-money";
import { isPlacementBankInvoiceId, isPlacementReserveId, recoverPlacementInvoice } from "@/lib/server/placement-invoice-recovery";
import { rateLimited } from "@/lib/server/rate-limit";

const privateResponse = (response: Response) => {
  response.headers.set("cache-control", "private, no-store");
  return response;
};

const unavailable = () => privateResponse(problem(503, "Не вдалося звірити рахунок", "Спробуйте ще раз пізніше."));

export const POST = async (request: Request, { params }: { params: Promise<{ id: string }> }) => {
  try {
    const admin = await getAdmin();
    if (!admin) return privateResponse(problem(404, "Не знайдено"));
    if (request.headers.get("origin") !== new URL(request.url).origin) return privateResponse(problem(403, "Заборонено"));
    const { id } = await params;
    if (!isPlacementReserveId(id)) return privateResponse(problem(404, "Не знайдено"));
    const limited = await rateLimited("adminDecision", admin.id);
    if (limited) return privateResponse(limited);
    const body = await readJson(request);
    if (!body) return privateResponse(problem(400, "Перевірте дані для звірки"));
    const { bankInvoiceId, totp } = body;
    if (bankInvoiceId !== undefined && (typeof bankInvoiceId !== "string" || !isPlacementBankInvoiceId(bankInvoiceId))) {
      return privateResponse(problem(400, "Перевірте номер рахунку Monobank"));
    }
    const factor = await checkSecondFactor({ adminId: admin.id, code: totp });
    if (!factor.ok) return privateResponse(problem(factor.status, factor.title, factor.detail));
    return recoveryResponse(await recoverPlacementInvoice({ reference: id, bankInvoiceId, adminUserId: admin.id }));
  } catch {
    // Помилка провайдера може містити банківський ID. Віддаємо лише службовий стан.
    return unavailable();
  }
};

const recoveryResponse = (result: Awaited<ReturnType<typeof recoverPlacementInvoice>>): Response => {
  switch (result.kind) {
    case "recovered": return privateResponse(Response.json({ status: result.status }));
    case "linked_pending": return privateResponse(Response.json({ status: "check_pending" }, { status: 202 }));
    case "missing": return privateResponse(problem(404, "Не знайдено"));
    case "candidate_required": return privateResponse(problem(400, "Вкажіть номер рахунку Monobank"));
    case "conflict": return privateResponse(problem(409, "Стан операції змінився", "Оновіть сторінку й перевірте статус."));
    case "unconfirmed": return privateResponse(problem(409, "Банк не підтвердив цей рахунок", "Перевірте номер рахунку й код операції."));
    case "unavailable": return unavailable();
  }
};
