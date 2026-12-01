// POST /api/admin/fee-disputes/:id/decision {decision: "paid" | "not_paid", comment, totp} — рішення у спорі щодо
// комісії за фактом. Це грошове рішення: лише адміністратор, код другого фактора (ADMIN_TOTP_SECRET) до будь-якого
// запису й лист власнику. Обидві сторони отримують рядок у розмові з коментарем і сповіщення.

import { problem, readJson } from "@/lib/api/problem";
import { checkComment } from "@/lib/admin/decisions";
import type { FeeDecision } from "@/lib/deals/types";
import { checkSecondFactor, notifyFeeDecision } from "@/lib/server/admin-money";
import { announceFeeEvent } from "@/lib/server/fee-announce";
import { decideFeeDispute } from "@/lib/server/fee-dispute-repo";
import { route } from "@/lib/server/route";

const DECISIONS: FeeDecision[] = ["paid", "not_paid"];

const OUTCOME: Record<FeeDecision, string> = {
  paid: "платіж був",
  not_paid: "платежу не було, етап знову чекає оплати",
};

export const POST = route<"admin", undefined, { id: string }>({ auth: "admin", rate: "adminDecision" }, async ({ request, user, params }) => {
  const body = await readJson(request);
  const decision = DECISIONS.find((item) => item === body?.decision);
  if (!decision) return problem(400, "Невідоме рішення");
  const checked = checkComment(body?.comment);
  if ("error" in checked) return problem(400, "Потрібен коментар", checked.error);
  const factor = await checkSecondFactor({ adminId: user.id, code: body?.totp });
  if (!factor.ok) return problem(factor.status, factor.title, factor.detail);
  const result = await decideFeeDispute({ id: params.id, decision, adminEmail: user.email, comment: checked.comment });
  if (result === null) return problem(404, "Не знайдено");
  if (typeof result === "string") return problem(409, "Рішення не застосовано", result);
  const { deal, stage, ownerUserId } = result;
  // Збій листа рішення не скасовує.
  await notifyFeeDecision({ dealNumber: deal.number, decision, stageAmount: stage.amount, adminEmail: user.email }).catch(() => undefined);
  const line = `Модератор розглянув спір щодо оплати за угодою ${deal.number}, етап «${stage.title}»: ${OUTCOME[decision]}. Коментар модератора: ${checked.comment}`;
  await announceFeeEvent({ deal, ownerUserId, line, action: `fee_dispute_${decision}`, event: params.id, to: ["customer", "performer"] });
  return Response.json({ deal }, { headers: { "cache-control": "private, no-store" } });
});
