// lib/fees/marks.ts
//
// Позначка оплати в прямій угоді з комісією за фактом: скільки її можна скасувати, коли комісію пора записати в журнал
// і коли про неї можна сперечатися. Чисті функції без часу всередині («зараз» передають ззовні): ними користуються
// сервер (рішення) й екран угоди (які кнопки показати). Угод без `fee` ці правила не стосуються.

import type { Deal, DealStage, FeeDecision, FeeSide, StageFeeDispute } from "@/lib/deals/types";
import { feeFor, isStagePaid, stageBaseKop } from "./fees";
import type { FeeTypes } from "./fees.types";

/** Скільки хвилин після позначки її можна скасувати. Комісію записуємо, коли цей час минув (або раніше, за згодою другої сторони). */
export const FEE_UNDO_MINUTES = 30;
export const FEE_UNDO_MS = FEE_UNDO_MINUTES * 60 * 1000;
/** Скільки днів після запису комісії можна відкрити спір. */
export const FEE_DISPUTE_DAYS = 14;
export const FEE_DISPUTE_REASON_MIN = 10;
export const FEE_DISPUTE_REASON_MAX = 500;
const DAY_MS = 86_400_000;

export namespace FeeMarkTypes {
  /** Хто питає і коли («зараз» у мілісекундах). */
  export type Actor = { side: FeeSide; now: number };
}

type PaidStage = Pick<DealStage, "status" | "paidMark" | "claimedAt" | "fundedAt" | "receiptAt" | "feeBookedAt" | "feeDispute">;

/** Чи діють на угоду правила позначок: прямий переказ із записаною комісією. */
export const hasPostpaidFee = (deal: Pick<Deal, "method" | "fee">): boolean => deal.method === "direct" && Boolean(deal.fee);

/**
 * Хто й коли позначив оплату етапу. Без `paidMark` (оплата з блокчейну чи позначка, старіша за це поле): «Я оплатив(ла)»
 * лишає claimedAt, а «Оплату отримано» без нього лише fundedAt.
 */
export const markOf = (stage: PaidStage): { by: FeeSide; at: string } | null => {
  if (stage.paidMark) return stage.paidMark;
  if (stage.claimedAt) return { by: "customer", at: stage.claimedAt };
  return stage.fundedAt ? { by: "performer", at: stage.fundedAt } : null;
};

/**
 * Чи погодилась друга сторона з позначкою. Позначку замовника підтверджує «Оплату отримано» виконавця (етап пішов далі
 * claimed), позначку виконавця приймання роботи замовником (released). Здача етапу виконавцем згодою замовника не є.
 */
export const isMarkAgreed = (stage: PaidStage): boolean => {
  if (!stage.paidMark) return false;
  return stage.paidMark.by === "customer" ? stage.status !== "claimed" : stage.status === "released";
};

/** Чому позначку скасувати не можна (текст для людини) або null, коли можна. */
export const undoError = (deal: Pick<Deal, "method" | "fee">, stage: PaidStage, { side, now }: FeeMarkTypes.Actor): string | null => {
  const mark = stage.paidMark;
  if (!hasPostpaidFee(deal) || !mark) return "Цю позначку скасувати не можна.";
  if (mark.by !== side) return "Скасувати позначку може лише той, хто її поставив.";
  if (stage.feeDispute?.status === "open") return "Щодо цієї оплати відкрито спір: рішення ухвалить модератор.";
  if (stage.feeDispute) return "Модератор уже розглянув спір щодо цієї оплати.";
  // Чек замовника після позначки виконавця теж відповідь другої сторони.
  const answered = mark.by === "customer" ? stage.status !== "claimed" : stage.status !== "funded" || Date.parse(stage.receiptAt ?? "") >= Date.parse(mark.at);
  if (answered) return "Після цієї позначки угода вже рушила далі: скасувати її не можна.";
  if (stage.feeBookedAt || now >= Date.parse(mark.at) + FEE_UNDO_MS) return "Час на скасування минув. Якщо позначка помилкова, відкрийте спір.";
  return null;
};

/** До якого моменту (мс) триває скасування для того, хто позначив; null, коли скасувати вже не можна. */
export const undoDeadline = (deal: Pick<Deal, "method" | "fee">, stage: PaidStage, actor: FeeMarkTypes.Actor): number | null =>
  undoError(deal, stage, actor) === null && stage.paidMark ? Date.parse(stage.paidMark.at) + FEE_UNDO_MS : null;

/** Етап без позначки: чекає оплати, ніби її не ставили. Чек, результат і мітки нагадувань лишаються. */
const unmarked = (stage: DealStage): DealStage => {
  const { claimedAt: _claimed, paidVia: _via, fundedAt: _funded, paidMark: _mark, ...rest } = stage;
  return { ...rest, status: "pending" };
};

const withStage = (deal: Deal, next: DealStage): Deal => ({ ...deal, stages: deal.stages.map((item) => (item.id === next.id ? next : item)) });

/** «Скасувати позначку»: нова угода або текст помилки. */
export const undoMark = (deal: Deal, stageId: string | undefined, actor: FeeMarkTypes.Actor): Deal | string => {
  const stage = deal.stages.find((item) => item.id === stageId);
  if (!stage) return "Етапу не знайдено.";
  return undoError(deal, stage, actor) ?? withStage(deal, unmarked(stage));
};

/**
 * Чи пора записати комісію за етап: оплату позначено, ще не записано, спору немає, а позначку вже не скасувати (її нема,
 * друга сторона погодилась, час минув) або модератор вирішив, що платіж був.
 */
const isFeeDue = (deal: Deal, stage: DealStage, now: number): boolean => {
  if (!isStagePaid(deal, stage) || stage.feeBookedAt || stage.feeDispute?.status === "open") return false;
  if (!stage.paidMark || stage.feeDispute?.status === "paid" || isMarkAgreed(stage)) return true;
  return now >= Date.parse(stage.paidMark.at) + FEE_UNDO_MS;
};

/** Нарахування, які треба записати за цією угодою зараз. Нараховуємо лише з угод `direct`, де записано `fee`. */
export const dueAccruals = (deal: Deal, now: number): FeeTypes.Accrual[] => {
  if (!deal.fee || !hasPostpaidFee(deal)) return [];
  const { rateBp } = deal.fee;
  return deal.stages
    .filter((stage) => isFeeDue(deal, stage, now))
    .map((stage) => {
      const baseKop = stageBaseKop(stage);
      return { dealId: deal.id, stageId: stage.id, round: stage.feeRound ?? 0, baseKop, rateBp, amountKop: feeFor(baseKop, rateBp) };
    });
};

/** Чому цій стороні зараз не відкрити спір щодо комісії (текст для людини) або null, коли можна. */
export const disputeError = (deal: Pick<Deal, "method" | "fee">, stage: DealStage, { side, now }: FeeMarkTypes.Actor): string | null => {
  const mark = markOf(stage);
  if (!hasPostpaidFee(deal) || !mark || !isStagePaid(deal, stage)) return "Спір можна відкрити лише щодо позначеної оплати.";
  if (stage.feeDispute?.status === "open") return "Спір щодо цієї оплати вже на розгляді.";
  if (stage.feeDispute?.status === "paid") return "Модератор уже вирішив: платіж був.";
  if (stage.feeBookedAt && now > Date.parse(stage.feeBookedAt) + FEE_DISPUTE_DAYS * DAY_MS) return `Спір можна відкрити протягом ${FEE_DISPUTE_DAYS} днів після нарахування. Строк минув.`;
  if (mark.by === side && undoError(deal, stage, { side, now }) === null) return "Поки діє час на скасування, просто скасуйте позначку.";
  return null;
};

export const checkDisputeReason = (raw: unknown): { reason: string } | { error: string } => {
  const reason = typeof raw === "string" ? raw.trim() : "";
  if (reason.length < FEE_DISPUTE_REASON_MIN) return { error: `Опишіть, що сталося: хоча б ${FEE_DISPUTE_REASON_MIN} символів.` };
  if (reason.length > FEE_DISPUTE_REASON_MAX) return { error: `Опис задовгий: до ${FEE_DISPUTE_REASON_MAX} символів.` };
  return { reason };
};

/** Угода з відкритим спором на етапі або текст помилки. */
export const withOpenDispute = (deal: Deal, stageId: string | undefined, input: FeeMarkTypes.Actor & { id: string }): Deal | string => {
  const stage = deal.stages.find((item) => item.id === stageId);
  if (!stage) return "Етапу не знайдено.";
  const open: StageFeeDispute = { id: input.id, by: input.side, status: "open", openedAt: new Date(input.now).toISOString() };
  return disputeError(deal, stage, input) ?? withStage(deal, { ...stage, feeDispute: open });
};

/**
 * Рішення модератора. «Платіж був»: спір закрито, комісія лишається або стає належною. «Платежу не було»: етап повертається
 * в pending, завершена угода знову прийнята, а наступна справжня оплата нарахується з новим номером.
 */
export const resolveDispute = (deal: Deal, input: { stageId: string; disputeId: string; decision: FeeDecision }, now: number): Deal | string => {
  const stage = deal.stages.find((item) => item.id === input.stageId);
  const open = stage?.feeDispute;
  if (!stage || open?.id !== input.disputeId || open.status !== "open") return "Цей спір уже закрито.";
  const feeDispute: StageFeeDispute = { ...open, status: input.decision, decidedAt: new Date(now).toISOString() };
  if (input.decision === "paid") return withStage(deal, { ...stage, feeDispute });
  const { deliveredAt: _delivered, releasedAt: _released, feeBookedAt: _booked, ...rest } = unmarked(stage);
  const next = withStage(deal, { ...rest, feeDispute, feeRound: (stage.feeRound ?? 0) + 1 });
  return deal.status === "completed" ? { ...next, status: "accepted" } : next;
};
