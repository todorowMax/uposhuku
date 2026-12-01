// POST /api/deals/:id/fee-mark {action: "undo" | "dispute", stageId, reason?} — позначка оплати в прямій угоді з комісією.
// «undo»: той, хто щойно позначив оплату, скасовує позначку. «dispute»: сторона не згодна з позначкою й пише причину,
// рішення ухвалить модератор. Строки й умови перевіряє сервер (lib/fees/marks.ts), сторону визначає він же, чужа угода
// дає 404. Гроші тут не рухаються.

import { problem, readJson } from "@/lib/api/problem";
import { undoPaymentMark } from "@/lib/server/deal-repo";
import { announceFeeEvent } from "@/lib/server/fee-announce";
import { openFeeDispute } from "@/lib/server/fee-dispute-repo";
import { route } from "@/lib/server/route";
import type { FeeSide } from "@/lib/deals/types";

const UNDO_LINE: Record<FeeSide, (number: string) => string> = {
  customer: (n) => `Замовник скасував позначку про оплату за угодою ${n}`,
  performer: (n) => `Виконавець скасував позначку про отримання оплати за угодою ${n}`,
};

const undo = async (input: { userId: string; dealId: string; stageId?: string }): Promise<Response> => {
  const done = await undoPaymentMark(input);
  if (done === null) return problem(404, "Угоду не знайдено");
  if (typeof done === "string") return problem(409, "Позначку не скасовано", done);
  const { deal, side, ownerUserId, markedAt } = done;
  const action = side === "customer" ? "undo_claim" : "undo_confirm";
  await announceFeeEvent({ deal, ownerUserId, line: UNDO_LINE[side](deal.number), action, event: markedAt, to: [side === "customer" ? "performer" : "customer"] });
  return Response.json({ deal });
};

const DISPUTE_CLAIM: Record<FeeSide, string> = { customer: "замовник каже «Я не платив(ла)»", performer: "виконавець каже «Грошей не отримано»" };

const dispute = async (input: { userId: string; dealId: string; stageId?: string; reason: unknown }): Promise<Response> => {
  const opened = await openFeeDispute(input);
  if (opened === null) return problem(404, "Угоду не знайдено");
  if (typeof opened === "string") return problem(409, "Спір не відкрито", opened);
  const { deal, stage, ownerUserId, disputeId, side } = opened;
  const line = `За угодою ${deal.number} відкрито спір щодо оплати етапу «${stage.title}»: ${DISPUTE_CLAIM[side]}. Його розгляне модератор.`;
  await announceFeeEvent({ deal, ownerUserId, line, action: "fee_dispute", event: disputeId, to: ["customer", "performer"] });
  return Response.json({ deal }, { status: 201 });
};

export const POST = route<"user", undefined, { id: string }>({ auth: "user", rate: "dealAction" }, async ({ request, user, params }) => {
  const body = await readJson(request);
  const stageId = typeof body?.stageId === "string" ? body.stageId : undefined;
  if (body?.action === "undo") return undo({ userId: user.id, dealId: params.id, stageId });
  if (body?.action === "dispute") return dispute({ userId: user.id, dealId: params.id, stageId, reason: body.reason });
  return problem(400, "Невідома дія");
});
