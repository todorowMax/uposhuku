import { sql } from "drizzle-orm";
import { integer, sqliteTable, uniqueIndex } from "drizzle-orm/sqlite-core";

/** Маршрут звернення. Текст повідомлень залишається в Telegram. */
export const telegramSupportTickets = sqliteTable(
  "telegram_support_tickets",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userChatId: integer("user_chat_id").notNull(),
    groupChatId: integer("group_chat_id").notNull(),
    startMessageId: integer("start_message_id").notNull(),
    threadId: integer("thread_id"),
    creatingUntil: integer("creating_until"),
    closedByUpdate: integer("closed_by_update"),
  },
  (table) => [
    uniqueIndex("telegram_support_open_idx").on(table.userChatId).where(sql`${table.closedByUpdate} is null`),
    uniqueIndex("telegram_support_topic_idx").on(table.groupChatId, table.threadId),
  ],
);

/** Захищає дії підтримки від одночасної повторної доставки того самого вебхука. */
export const telegramSupportUpdates = sqliteTable("telegram_support_updates", {
  updateId: integer("update_id").primaryKey(),
  claimedAt: integer("claimed_at").notNull(),
  done: integer("done", { mode: "boolean" }).notNull().default(false),
});
