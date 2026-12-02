import { and, eq, isNull, lt, ne, or } from "drizzle-orm";
import { telegramSupportTickets as tickets, telegramSupportUpdates as updates } from "@/db/schema";
import { getDb } from "./db";

const LEASE_MS = 60_000;

export const claimSupportUpdate = async (updateId: number, now = Date.now()) => {
  const claimed = await getDb().insert(updates).values({ updateId, claimedAt: now })
    .onConflictDoUpdate({
      target: updates.updateId,
      set: { claimedAt: now },
      setWhere: and(eq(updates.done, false), lt(updates.claimedAt, now - LEASE_MS)),
    }).returning();
  return claimed[0]?.claimedAt ?? null;
};

export const finishSupportUpdate = async (updateId: number, claimedAt: number, done: boolean) => {
  const db = getDb();
  const claim = and(eq(updates.updateId, updateId), eq(updates.claimedAt, claimedAt));
  if (done) await db.update(updates).set({ done: true }).where(claim);
  else await db.delete(updates).where(claim);
};

const openTicket = (userChatId: number) => and(eq(tickets.userChatId, userChatId), isNull(tickets.closedByUpdate));

export const startSupport = async (params: { userChatId: number; groupChatId: number; startMessageId: number; updateId: number }) => {
  const { userChatId, groupChatId, startMessageId, updateId } = params;
  const db = getDb();
  // Якщо операторська група змінилася, стара тема більше не маршрутизується.
  await db.batch([
    db.update(tickets).set({ closedByUpdate: updateId }).where(and(openTicket(userChatId), ne(tickets.groupChatId, groupChatId))),
    db.insert(tickets).values({ userChatId, groupChatId, startMessageId }).onConflictDoNothing(),
  ]);
};

export const findSupportTicket = async (userChatId: number, groupChatId: number) => {
  const [ticket] = await getDb().select().from(tickets).where(and(openTicket(userChatId), eq(tickets.groupChatId, groupChatId))).limit(1);
  return ticket;
};

export const claimSupportTopic = async (id: number, now = Date.now()) => {
  const until = now + LEASE_MS;
  const [claimed] = await getDb().update(tickets).set({ creatingUntil: until })
    .where(and(eq(tickets.id, id), isNull(tickets.threadId), isNull(tickets.closedByUpdate), or(isNull(tickets.creatingUntil), lt(tickets.creatingUntil, now))))
    .returning();
  return claimed ? until : null;
};

export const finishSupportTopic = async (id: number, creatingUntil: number, threadId: number | null) => {
  const [ticket] = await getDb().update(tickets).set({ creatingUntil: null, threadId })
    .where(and(eq(tickets.id, id), eq(tickets.creatingUntil, creatingUntil), isNull(tickets.closedByUpdate))).returning();
  return ticket;
};

export const findSupportTopic = async (groupChatId: number, threadId: number) => {
  const [ticket] = await getDb().select().from(tickets).where(and(eq(tickets.groupChatId, groupChatId), eq(tickets.threadId, threadId))).limit(1);
  return ticket;
};

export const closeSupport = async (id: number, updateId: number) => {
  const [closed] = await getDb().update(tickets).set({ closedByUpdate: updateId })
    .where(and(eq(tickets.id, id), isNull(tickets.closedByUpdate))).returning();
  return Boolean(closed);
};
