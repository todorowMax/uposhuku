// /api/fees/invoices/[id] — стан рахунку за комісію (лише власник). Вебхук може запізнитися або не дійти до
// localhost, тож поки статус не фінальний, звіряємо його з банком і застосовуємо так само, як вебхук.

import { problem } from "@/lib/api/problem";
import { getSessionUser } from "@/lib/server/auth";
import { bankFailure, syncFeeInvoice } from "@/lib/server/fee-reconcile";
import { feeAccount, getFeeInvoice } from "@/lib/server/fee-repo";
import { FINAL_STATUSES } from "@/lib/server/placement-invoice-repo";
import { logServer } from "@/lib/telemetry/log";

export const GET = async (request: Request, { params }: { params: Promise<{ id: string }> }) => {
  const user = await getSessionUser();
  if (!user) return problem(401, "Потрібен вхід");
  const { id } = await params;
  let invoice = await getFeeInvoice(id, user.id);
  if (!invoice) return problem(404, "Рахунок не знайдено");

  if (!FINAL_STATUSES.includes(invoice.status)) {
    const result = await syncFeeInvoice(invoice);
    // Банк не відповів: віддаємо збережений статус, клієнт спитає ще раз.
    if ("failed" in result) logServer({ level: "warn", event: "fee_invoice_check_failed", ...bankFailure(result.failed), request });
    else invoice = (await getFeeInvoice(id, user.id)) ?? invoice;
  }
  const account = await feeAccount(user.id);
  return Response.json({ status: invoice.status, balanceKop: account.balanceKop }, { headers: { "cache-control": "no-store" } });
};
