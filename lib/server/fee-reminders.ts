// lib/server/fee-reminders.ts
//
// Крок cron (/api/internal/tick): нагадати боржнику про строк оплати комісії. Що й коли, вирішує чиста
// feeReminderStage (lib/fees/reminders.ts). Спірні нарахування строку не мають, тож лише спірний чи нульовий борг
// мовчить. Позначка в `fee_reminders` стає до відправки: людина дістає кожне нагадування один раз на строк. Далі
// звичайний диспетчер (lib/server/notify.ts) з налаштуваннями людини й тихими годинами.

import { asc, eq, isNull, sql } from "drizzle-orm";
import { feeEntries, feeReminders, users } from "@/db/schema";
import { dueDateOf, overdueKop } from "@/lib/fees/due";
import { feeReminderStage } from "@/lib/fees/reminders";
import { feeNotice } from "@/lib/telegram/notices";
import { logServer } from "@/lib/telemetry/log";
import { getDb } from "./db";
import { feeDueEntries } from "./fee-repo";
import { featureEnabledFor } from "./features";
import { notifyUser } from "./notify";

/** Скільки нагадувань шлемо за один прохід і скільки боржників читаємо за сторінку. */
export const FEE_REMINDER_LIMIT = 50;
const PAGE = 200;
/** Скільки сторінок переглядаємо за прохід, щоб не затримувати решту кроків. */
const MAX_PAGES = 10;

export namespace FeeReminderRunTypes {
  export type Report = { sent: number; errors: number };
  export type Debtor = { userId: string; email: string };
}

/** Живі акаунти з боргом (баланс більший за нуль), сторінками за id. */
const debtors = (page: number): Promise<FeeReminderRunTypes.Debtor[]> =>
  getDb()
    .select({ userId: feeEntries.userId, email: users.email })
    .from(feeEntries)
    .innerJoin(users, eq(users.id, feeEntries.userId))
    .where(isNull(users.deletedAt))
    .groupBy(feeEntries.userId, users.email)
    .having(sql`sum(${feeEntries.amount}) > 0`)
    .orderBy(asc(feeEntries.userId))
    .limit(PAGE)
    .offset(page * PAGE);

/** true, коли нагадування пішло саме в цьому виклику. */
const remind = async ({ userId, email }: FeeReminderRunTypes.Debtor, now: number): Promise<boolean> => {
  const entries = await feeDueEntries(userId);
  const dueAt = dueDateOf(entries);
  const stage = dueAt ? feeReminderStage(dueAt, now) : null;
  if (!dueAt || !stage) return false;
  const claimed = await getDb().insert(feeReminders).values({ userId, dueAt, stage, createdAt: now }).onConflictDoNothing().returning({ stage: feeReminders.stage });
  if (claimed.length === 0) return false;
  // Сума, яку треба сплатити до цього строку (після нього це прострочене).
  const amountKop = overdueKop(entries, Date.parse(dueAt) + 1);
  const restricts = await featureEnabledFor("fee_restrict", email);
  await notifyUser(userId, feeNotice({ userId, dueAt, stage, amountKop, restricts }), now);
  return true;
};

/** Збій на одній людині не зупиняє решту. */
const remindOne = async (debtor: FeeReminderRunTypes.Debtor, now: number, report: FeeReminderRunTypes.Report): Promise<void> => {
  try {
    if (await remind(debtor, now)) report.sent += 1;
  } catch (error) {
    report.errors += 1;
    logServer({ level: "error", event: "fee_reminder_failed", message: error instanceof Error ? error.message : String(error), detail: { userId: debtor.userId } });
  }
};

export const runFeeReminders = async (now = Date.now()): Promise<FeeReminderRunTypes.Report> => {
  const report: FeeReminderRunTypes.Report = { sent: 0, errors: 0 };
  for (let page = 0; page < MAX_PAGES && report.sent < FEE_REMINDER_LIMIT; page++) {
    const batch = await debtors(page);
    for (const debtor of batch) {
      if (report.sent >= FEE_REMINDER_LIMIT) break;
      await remindOne(debtor, now, report);
    }
    if (batch.length < PAGE) break;
  }
  return report;
};
