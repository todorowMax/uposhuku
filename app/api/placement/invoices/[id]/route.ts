// Статус рахунку за розміщення бачить лише власник. Поки рахунок незавершений, звіряємо його з банком.

import { problem } from "@/lib/api/problem";
import { getSessionUser } from "@/lib/server/auth";
import { closePreviousPlacementInvoice, withPlacementInvoiceLock } from "@/lib/server/placement-invoice-open";
import { FINAL_STATUSES, getPlacementInvoice, RECHECK_PLACEMENT_FAILURES } from "@/lib/server/placement-invoice-repo";
import { logPlacementBankFailure } from "@/lib/server/placement-payment-log";
import { syncPlacementInvoice } from "@/lib/server/placement-reconcile";
import { getPlacement } from "@/lib/server/placement-repo";

export const GET = async (_request: Request, { params }: { params: Promise<{ id: string }> }) => {
  const user = await getSessionUser();
  if (!user) return problem(401, "Потрібен вхід");
  const { id } = await params;
  let invoice = await getPlacementInvoice(id, user.id);
  if (!invoice) return problem(404, "Рахунок не знайдено");

  if (!FINAL_STATUSES.includes(invoice.status) || RECHECK_PLACEMENT_FAILURES.some((status) => status === invoice?.status)) {
    try {
      await syncPlacementInvoice(invoice, "owner");
    } catch (error) {
      logPlacementBankFailure("placement_invoice_check_failed", invoice, error);
    }
    invoice = (await getPlacementInvoice(id, user.id)) ?? invoice;
  }
  return Response.json({ status: invoice.status, placement: await getPlacement(user.id) }, { headers: { "cache-control": "private, no-store" } });
};


const stillOpen = () => problem(409, "Рахунок ще відкритий", "Банк не підтвердив закриття. Перевірте статус трохи згодом.");

export const POST = async (request: Request, { params }: { params: Promise<{ id: string }> }) => {
  const user = await getSessionUser();
  if (!user) return problem(401, "Потрібен вхід");
  if (request.headers.get("origin") !== new URL(request.url).origin) return problem(403, "Заборонено");
  const { id } = await params;
  return await withPlacementInvoiceLock(user.id, async () => {
    const invoice = await getPlacementInvoice(id, user.id);
    if (!invoice) return problem(404, "Рахунок не знайдено");
    try {
      if (invoice.status === "created") {
        const outcome = await closePreviousPlacementInvoice(invoice);
        if (outcome === "unavailable") return problem(502, "Не вдалося перевірити рахунок", "Спробуйте повторити перевірку трохи згодом.");
        if (outcome === "pending") return stillOpen();
      }
      const current = await getPlacementInvoice(id, user.id);
      if (!current || !FINAL_STATUSES.includes(current.status)) return stillOpen();
      return Response.json({ status: current.status, placement: await getPlacement(user.id) }, { headers: { "cache-control": "private, no-store" } });
    } catch (error) {
      logPlacementBankFailure("placement_invoice_check_failed", invoice, error);
      return problem(502, "Не вдалося перевірити рахунок", "Спробуйте повторити перевірку трохи згодом.");
    }
  }) ?? stillOpen();
};
