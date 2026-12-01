// lib/server/fee-gate.ts
//
// Ворота боргу комісії: поки прострочено, людина не публікує й не відновлює запит, не створює й не приймає угоду та
// не починає нову розмову (прапорець `fee_restrict`, правило в lib/fees/restriction.ts). Оплата, «Комісія платформи», виписка,
// видалення акаунта, прийняття умов, наявні розмови й дії з прийнятими угодами ворота не питають. Повертає готову
// відповідь 409 або null (за зразком phone-gate).

import { and, eq, inArray, sum } from "drizzle-orm";
import { conversations, deals, feeInvoices, users } from "@/db/schema";
import { problem } from "@/lib/api/problem";
import { performerUserId } from "@/lib/deals/parties";
import { formatKop } from "@/lib/deals/price";
import { FEE_COUNTERPARTY_CODE, FEE_COUNTERPARTY_DETAIL, FEE_OVERDUE_CODE } from "@/lib/fees/codes";
import { feeRestrictionOf, type FeeRestrictionTypes } from "@/lib/fees/restriction";
import { getDb } from "./db";
import { readVar } from "./env";
import { feeBankFailedRecently } from "./fee-bank-down";
import { feeDueEntries, PENDING_STATUSES } from "./fee-repo";
import { featureEnabledFor } from "./features";

type Person = { id: string; email: string };

const pendingKopOf = async (userId: string): Promise<number> => {
  const [row] = await getDb()
    .select({ total: sum(feeInvoices.amount) })
    .from(feeInvoices)
    .where(and(eq(feeInvoices.userId, userId), inArray(feeInvoices.status, PENDING_STATUSES)));
  return Number(row?.total ?? 0);
};

/** Обмеження цієї людини зараз або null. Журнал читаємо, лише коли прапорець увімкнений і заплатити є чим. */
export const feeRestrictionFor = async (user: Person, now = Date.now()): Promise<FeeRestrictionTypes.Restriction | null> => {
  const enabled = await featureEnabledFor("fee_restrict", user.email);
  if (!enabled || !readVar("MONOBANK_TOKEN")) return null;
  const bankReady = !(await feeBankFailedRecently(user.id, now));
  if (!bankReady) return null;
  const [entries, pendingKop] = await Promise.all([feeDueEntries(user.id), pendingKopOf(user.id)]);
  return feeRestrictionOf({ entries, now, enabled, bankReady, pendingKop });
};

export const feeGate = async (user: Person): Promise<Response | null> => {
  const restriction = await feeRestrictionFor(user);
  if (!restriction) return null;
  return problem(409, "Сплатіть комісію", `Сплатіть ${formatKop(restriction.overdueKop)}, щоб продовжити.`, "/problems/fee-overdue", FEE_OVERDUE_CODE);
};

/**
 * Дія, яка відкрила б нову розмову (написати виконавцю, перший відгук замовнику): наявну пару не чіпаємо.
 * `talk` це пара розмови, `user` той, хто її починає.
 */
export const feeNewTalkGate = async (user: Person, talk: { customerUserId: string; performerUserId: string }): Promise<Response | null> => {
  const [existing] = await getDb()
    .select({ id: conversations.id })
    .from(conversations)
    .where(and(eq(conversations.customerUserId, talk.customerUserId), eq(conversations.performerId, `me-${talk.performerUserId}`)))
    .limit(1);
  return existing ? null : feeGate(user);
};

/** Друга сторона угоди, якщо людина справді її сторона `side`; інакше null (чужому про борг не розповідаємо). */
const counterpartyOf = async (userId: string, dealId: string, side: "customer" | "performer"): Promise<string | null> => {
  const [row] = await getDb().select({ ownerUserId: deals.ownerUserId, performerId: deals.performerId }).from(deals).where(eq(deals.id, dealId)).limit(1);
  if (!row) return null;
  const performer = performerUserId(row.performerId);
  if (side === "customer") return row.ownerUserId === userId ? performer : null;
  return performer === userId ? row.ownerUserId : null;
};

/**
 * Прийняття угоди це нова угода для обох: відмова, якщо боржник той, хто приймає (`fee_overdue`), або той, чию стару
 * пропозицію приймають (`fee_overdue_counterparty`).
 */
export const feeAcceptGate = async (user: Person, dealId: string, side: "customer" | "performer"): Promise<Response | null> => {
  const own = await feeGate(user);
  if (own) return own;
  const otherId = await counterpartyOf(user.id, dealId, side);
  if (!otherId) return null;
  const [other] = await getDb().select({ id: users.id, email: users.email }).from(users).where(eq(users.id, otherId)).limit(1);
  if (!other || !(await feeRestrictionFor(other))) return null;
  return problem(409, "Угоду зараз не прийняти", FEE_COUNTERPARTY_DETAIL, "/problems/fee-overdue", FEE_COUNTERPARTY_CODE);
};
