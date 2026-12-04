import { and, count, desc, eq, exists, or, sql } from "drizzle-orm";
import { conversations, dealComplaints, deals, feeDisputes, moderationActions } from "@/db/schema";
import type { AdminUsersTypes } from "@/lib/admin/users.types";
import { userDeals } from "./admin-users";
import { getDb } from "./db";

const CASE_LIMIT = 10;
const CHAT_PAGE_SIZE = 30;

const dealDispute = (db: ReturnType<typeof getDb>) => or(
  sql`json_extract(${deals.data}, '$.disputed') = 1`,
  sql`exists (select 1 from json_each(${deals.data}, '$.stages') as stage where json_extract(stage.value, '$.status') = 'disputed')`,
  exists(db.select({ id: moderationActions.id }).from(moderationActions).where(eq(moderationActions.dealId, deals.id))),
);

export const getAdminUserActivity = async (id: string, before: AdminUsersTypes.Cursor | null) => {
  const db = getDb();
  const chatsWhere = or(eq(conversations.customerUserId, id), eq(conversations.performerUserId, id));
  const complaint = db.select({ id: dealComplaints.id }).from(dealComplaints).where(eq(dealComplaints.dealId, deals.id))
    .orderBy(desc(dealComplaints.createdAt), desc(dealComplaints.id)).limit(1);
  const feeCase = db.select({ id: feeDisputes.id }).from(feeDisputes).where(eq(feeDisputes.dealId, deals.id))
    .orderBy(desc(feeDisputes.createdAt), desc(feeDisputes.id)).limit(1);
  const caseLink = db.select({ href: sql<string>`case
    when ${dealDispute(db)} then '/admin/disputes/' || ${deals.id}
    when ${exists(complaint)} then '/admin/complaints/' || ${complaint}
    else '/admin/fee-disputes/' || ${feeCase} end`,
  }).from(deals).where(and(
    eq(deals.ownerUserId, conversations.customerUserId), eq(deals.performerId, conversations.performerId),
    sql`coalesce(nullif(json_extract(${deals.data}, '$.conversationId'), ''), ${conversations.id}) = ${conversations.id}`,
    or(dealDispute(db), exists(complaint), exists(feeCase)),
  )).orderBy(desc(deals.updatedAt), desc(deals.id)).limit(1);
  const [chats, chatCount, complaints, disputes, feeCases] = await db.batch([
    db.select({
      id: conversations.id, createdAt: conversations.createdAt, updatedAt: conversations.updatedAt,
      asCustomer: sql<boolean>`${conversations.customerUserId} = ${id}`.mapWith(Boolean),
      caseHref: sql<string | null>`${caseLink}`,
    }).from(conversations)
      .where(and(chatsWhere, before ? sql`(${conversations.createdAt}, ${conversations.id}) < (${before.at}, ${before.id})` : undefined))
      .orderBy(desc(conversations.createdAt), desc(conversations.id)).limit(CHAT_PAGE_SIZE + 1),
    db.select({ total: count() }).from(conversations).where(chatsWhere),
    db.select({ id: dealComplaints.id, at: dealComplaints.createdAt }).from(deals)
      .innerJoin(dealComplaints, eq(dealComplaints.dealId, deals.id)).where(userDeals(id))
      .orderBy(desc(dealComplaints.createdAt), desc(dealComplaints.id)).limit(CASE_LIMIT),
    db.select({ id: deals.id, at: deals.updatedAt }).from(deals).where(and(userDeals(id), dealDispute(db)))
      .orderBy(desc(deals.updatedAt), desc(deals.id)).limit(CASE_LIMIT),
    db.select({ id: feeDisputes.id, at: feeDisputes.createdAt }).from(deals)
      .innerJoin(feeDisputes, eq(feeDisputes.dealId, deals.id)).where(userDeals(id))
      .orderBy(desc(feeDisputes.createdAt), desc(feeDisputes.id)).limit(CASE_LIMIT),
  ]);
  const visibleChats = chats.slice(0, CHAT_PAGE_SIZE);
  const last = visibleChats.at(-1);
  const next = last && chats.length > CHAT_PAGE_SIZE ? `${last.createdAt}:${last.id}` : null;
  return { chats: visibleChats, next, chatCount: chatCount[0].total, complaints, disputes, feeCases };
};
