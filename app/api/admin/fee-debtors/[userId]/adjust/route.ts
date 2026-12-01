// POST /api/admin/fee-debtors/:userId/adjust {amountKop, reason, totp} — ручне коригування комісії: додатна сума
// збільшує борг, від'ємна зменшує. Грошове рішення: лише адміністратор, код другого фактора до запису й лист власнику.
// Причину людина бачить у журналі на екрані «Комісія платформи».

import { problem, readJson } from "@/lib/api/problem";
import { checkComment } from "@/lib/admin/decisions";
import { isAdjustmentKop } from "@/lib/fees/adjustment";
import { checkSecondFactor, notifyFeeAdjustment } from "@/lib/server/admin-money";
import { addFeeAdjustment } from "@/lib/server/fee-debtors";
import { route } from "@/lib/server/route";

export const POST = route<"admin", undefined, { userId: string }>({ auth: "admin", rate: "adminDecision" }, async ({ request, user, params }) => {
  const body = await readJson(request);
  const amountKop = body?.amountKop;
  if (!isAdjustmentKop(amountKop)) return problem(400, "Сума не підходить", "Вкажіть ненульову суму в копійках, не більшу за 100 000 ₴.");
  const checked = checkComment(body?.reason);
  if ("error" in checked) return problem(400, "Потрібна причина", checked.error);
  const factor = await checkSecondFactor({ adminId: user.id, code: body?.totp });
  if (!factor.ok) return problem(factor.status, factor.title, factor.detail);
  const saved = await addFeeAdjustment({ userId: params.userId, amountKop, reason: checked.comment, adminEmail: user.email });
  if (!saved) return problem(404, "Не знайдено");
  // Збій листа запису не скасовує.
  await notifyFeeAdjustment({ userId: params.userId, amountKop, adminEmail: user.email }).catch(() => undefined);
  return Response.json({ ok: true }, { status: 201, headers: { "cache-control": "private, no-store" } });
});
