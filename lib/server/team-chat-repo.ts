import { alias } from "drizzle-orm/sqlite-core";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { conversations, managedPerformers, messages, profiles, users } from "@/db/schema";
import { getDb } from "./db";

const customer = alias(users, "team_chat_customer");

const teamThreads = () => getDb()
  .select({
    conversation: conversations,
    profileName: profiles.name,
    customerName: customer.displayName,
    customerDeletedAt: customer.deletedAt,
    lastSender: sql<"customer" | "performer" | null>`(
      select ${messages.from} from ${messages}
      where ${messages.conversationId} = ${conversations.id} and ${messages.kind} = 'text'
        and ${messages.from} <> 'support'
      order by ${messages.createdAt} desc, ${messages.id} desc limit 1
    )`,
  })
  .from(conversations)
  .innerJoin(managedPerformers, eq(managedPerformers.userId, conversations.performerUserId))
  .leftJoin(profiles, eq(profiles.userId, managedPerformers.userId))
  .innerJoin(customer, eq(customer.id, conversations.customerUserId));

export const TEAM_THREAD_PAGE_SIZE = 50;

export const listTeamThreads = async (filter: { userId: string | null; page: number }) => {
  const rows = await teamThreads()
    .where(filter.userId ? eq(managedPerformers.userId, filter.userId) : undefined)
    .orderBy(desc(conversations.updatedAt), desc(conversations.id))
    .limit(TEAM_THREAD_PAGE_SIZE + 1)
    .offset((filter.page - 1) * TEAM_THREAD_PAGE_SIZE);
  return { rows: rows.slice(0, TEAM_THREAD_PAGE_SIZE), hasMore: rows.length > TEAM_THREAD_PAGE_SIZE };
};

/** Видимі лише розмови, де виконавець належить до команди. Прихований профіль лишається доступним команді. */
export const getTeamThread = async (id: string) => {
  const [thread] = await teamThreads().where(eq(conversations.id, id)).limit(1);
  return thread ?? null;
};

export const listTeamChatProfiles = () => getDb()
  .select({ id: managedPerformers.userId, name: profiles.name })
  .from(managedPerformers)
  .leftJoin(profiles, eq(profiles.userId, managedPerformers.userId))
  .orderBy(asc(profiles.name), asc(managedPerformers.userId));

/** Лише оператори в адмінці бачать ідентифікатори авторів. */
export const listTeamMessageActors = (conversationId: string, ids: string[]) => {
  if (!ids.length) return Promise.resolve(new Map<string, string>());
  // Поля в D1 обмежено сотнею параметрів, а сторінка містить до 500 реплік.
  return getDb().select({ id: messages.id, actor: messages.teamActorUserId })
    .from(messages)
    .where(and(eq(messages.conversationId, conversationId), sql`${messages.id} in (select value from json_each(${JSON.stringify(ids)}))`))
    .then((rows) => new Map(rows.flatMap(({ id, actor }) => actor ? [[id, actor] as const] : [])));
};
