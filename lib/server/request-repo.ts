// lib/server/request-repo.ts
//
// Запити замовників і відгуки виконавців на D1.

import { and, asc, desc, eq, inArray, isNull, ne, notInArray } from "drizzle-orm";
import { requestFiles, requestTags, requests, responses } from "@/db/schema";
import type { MyResponse } from "@/lib/feed/types";
import type { PublishedRequest, RequestDraft } from "@/lib/requests/types";
import { answerDeadline, restoreWindowMs } from "@/lib/requests/lifetime";
import { RESTORE_WINDOW_MS, isDeadline, type ResponseStatus } from "@/lib/requests/types";
import { newId } from "@/lib/ids";
import { stripContacts } from "@/lib/chat/contacts";
import type { PublicRequest } from "@/lib/requests/public";
import { getDb, inChunks } from "./db";
import type { RequestDraftSource } from "./request-draft-source";
import { deleteRequestFileKeys, toRequestFile } from "./request-files";

type Row = typeof requests.$inferSelect;

/** Кінець доби на відновлення (ms) для закритого запиту; null, якщо відновлювати нічого або вже пізно. */
const restoreDeadline = (row: Pick<Row, "status" | "closedAt" | "closeReason" | "hiddenAt">, now: number): number | null => {
  if (row.status !== "closed" || row.closedAt === null || row.hiddenAt !== null) return null;
  const until = row.closedAt + restoreWindowMs(row.closeReason, RESTORE_WINDOW_MS);
  return until > now ? until : null;
};

const restoreUntilIso = (row: Pick<Row, "status" | "closedAt" | "closeReason" | "hiddenAt">, now: number): string | null => {
  const until = restoreDeadline(row, now);
  return until === null ? null : new Date(until).toISOString();
};

const hydrate = async (rows: Row[]): Promise<PublishedRequest[]> => {
  if (rows.length === 0) return [];
  const db = getDb();
  const ids = rows.map((row) => row.id);
  const [tagRows, fileRows] = await Promise.all([
    inChunks(ids, (chunk) => db.select().from(requestTags).where(inArray(requestTags.requestId, chunk))),
    inChunks(ids, (chunk) => db.select().from(requestFiles).where(inArray(requestFiles.requestId, chunk))),
  ]);
  const now = Date.now();
  return rows.map((row) => ({
    id: row.id,
    text: row.text,
    budget: row.budget,
    deadline: isDeadline(row.deadline) ? row.deadline : null,
    deadlineDate: row.deadlineDate,
    cityId: row.cityId,
    tags: tagRows.filter((tag) => tag.requestId === row.id).map((tag) => ({ id: tag.tagId, label: tag.label })),
    files: fileRows.filter((file) => file.requestId === row.id).sort((a, b) => a.id - b.id).map(toRequestFile),
    channelOptIn: row.channelOptIn,
    status: row.status,
    createdAt: new Date(row.createdAt).toISOString(),
    editedAt: row.editedAt === null ? null : new Date(row.editedAt).toISOString(),
    restoreUntil: restoreUntilIso(row, now),
    closeReason: row.closeReason,
    renewalDeadline: row.status === "open" && row.renewalAskedAt !== null ? new Date(answerDeadline(row.renewalAskedAt) as number).toISOString() : null,
  }));
};

/** Забирає завантажені файли в запит: лише мої й ще не прикріплені, тож чужий id нічого не зачепить. */
const claimFiles = (userId: string, requestId: string, refs: { id: number }[]) =>
  getDb()
    .update(requestFiles)
    .set({ requestId })
    .where(and(inArray(requestFiles.id, refs.map((ref) => ref.id)), eq(requestFiles.uploaderUserId, userId), isNull(requestFiles.requestId)));

export const createRequest = async (userId: string, draft: RequestDraft, source?: RequestDraftSource | null): Promise<PublishedRequest> => {
  const db = getDb();
  const id = newId("req");
  const now = Date.now();
  const statements = [
    db.insert(requests).values({
      id, userId, text: draft.text, budget: draft.budget ?? null, deadline: draft.deadline ?? null,
      deadlineDate: draft.deadlineDate ?? null, cityId: draft.cityId ?? null, status: "open",
      channelOptIn: draft.channelOptIn !== false, createdAt: now, renewedAt: now,
      draftSourceId: source?.id, draftReplyRef: source?.replyRef,
    }),
    ...(draft.tags.length ? [db.insert(requestTags).values(draft.tags.map((tag) => ({ requestId: id, tagId: tag.id, label: tag.label })).filter((tag, index, all) => all.findIndex((other) => other.tagId === tag.tagId) === index))] : []),
    ...(draft.files.length ? [claimFiles(userId, id, draft.files)] : []),
  ];
  await db.batch(statements as [(typeof statements)[number], ...(typeof statements)[number][]]);
  const [saved] = await hydrate(await db.select().from(requests).where(eq(requests.id, id)).limit(1));
  return saved;
};

export const listRequests = async (userId: string) =>
  hydrate(await getDb().select().from(requests).where(eq(requests.userId, userId)).orderBy(desc(requests.createdAt)));

/** Свій запит за id; чужий — як неіснуючий. */
export const findRequest = async (userId: string, id: string): Promise<PublishedRequest | null> => {
  const rows = await getDb().select().from(requests).where(and(eq(requests.id, id), eq(requests.userId, userId))).limit(1);
  return (await hydrate(rows))[0] ?? null;
};

/**
 * Закриває свій запит. `closed_at` ставиться лише коли запит був відкритий: повторне закриття вікно відновлення не продовжує.
 * Чужий чи неіснуючий запит дає null.
 */
export const closeRequest = async (userId: string, id: string, now = Date.now()): Promise<PublishedRequest | null> => {
  const db = getDb();
  const own = and(eq(requests.id, id), eq(requests.userId, userId));
  await db.update(requests).set({ status: "closed", closedAt: now }).where(and(own, eq(requests.status, "open")));
  return findRequest(userId, id);
};

/**
 * Відновлює свій закритий запит у межах доби від першого закриття (7 діб, якщо його закрито через строк життя). `createdAt`, правки, теги й файли не міняються.
 * Чужий, неіснуючий чи відкритий запит: not_found; закритий, але доба минула (або `closed_at` порожній): window_expired.
 */
export const reopenRequest = async (userId: string, id: string, now = Date.now()): Promise<PublishedRequest | "not_found" | "window_expired"> => {
  const db = getDb();
  const [row] = await db.select().from(requests).where(and(eq(requests.id, id), eq(requests.userId, userId))).limit(1);
  if (!row || row.status !== "closed") return "not_found";
  if (restoreDeadline(row, now) === null) return "window_expired";
  // Строк життя починається заново: інакше запит, закритий через строк, закрився б знову в найближчий tick.
  await db.update(requests).set({ status: "open", closedAt: null, closeReason: null, renewedAt: now, renewalAskedAt: null }).where(and(eq(requests.id, id), eq(requests.status, "closed")));
  return (await findRequest(userId, id)) ?? "not_found";
};

/**
 * Правка свого відкритого запиту: текст, умови, теги й файли замінюються одним пакетом; `createdAt` не змінюється,
 * тож порядок у списках лишається. Чужий чи неіснуючий запит — not_found, закритий — closed.
 */
export const updateRequest = async (userId: string, id: string, draft: RequestDraft): Promise<PublishedRequest | "not_found" | "closed"> => {
  const db = getDb();
  const now = Date.now();
  const [row] = await db.select().from(requests).where(and(eq(requests.id, id), eq(requests.userId, userId))).limit(1);
  if (!row) return "not_found";
  if (row.status !== "open") return "closed";
  const tags = draft.tags.map((tag) => ({ requestId: id, tagId: tag.id, label: tag.label })).filter((tag, index, all) => all.findIndex((other) => other.tagId === tag.tagId) === index);
  // Дату не міняли: готовий строк лишається знімком першого збереження, а не перераховується від сьогодні.
  const deadlineDate = draft.deadlineDate ?? null;
  const deadline = deadlineDate !== null && deadlineDate === row.deadlineDate ? row.deadline : (draft.deadline ?? null);
  // Файли, яких у новій чернетці вже нема: рядок іде в тому ж пакеті, байти в R2 прибираємо після нього.
  const keep = draft.files.map((file) => file.id);
  const dropped = await db
    .select({ id: requestFiles.id, key: requestFiles.key })
    .from(requestFiles)
    .where(and(eq(requestFiles.requestId, id), keep.length ? notInArray(requestFiles.id, keep) : undefined));
  const statements = [
    db
      .update(requests)
      .set({ text: draft.text, budget: draft.budget ?? null, deadline, deadlineDate, cityId: draft.cityId ?? null, channelOptIn: draft.channelOptIn !== false, editedAt: now, editCount: row.editCount + 1 })
      .where(and(eq(requests.id, id), eq(requests.status, "open"))),
    db.delete(requestTags).where(eq(requestTags.requestId, id)),
    ...(dropped.length ? [db.delete(requestFiles).where(inArray(requestFiles.id, dropped.map((file) => file.id)))] : []),
    ...(tags.length ? [db.insert(requestTags).values(tags)] : []),
    ...(draft.files.length ? [claimFiles(userId, id, draft.files)] : []),
  ];
  await db.batch(statements as [(typeof statements)[number], ...(typeof statements)[number][]]);
  await deleteRequestFileKeys(dropped.flatMap((file) => (file.key ? [file.key] : [])));
  return (await findRequest(userId, id)) ?? "not_found";
};

/**
 * Запит для публічної сторінки /zapyt/<id>. Лише потрібні поля, зібрані вручну: id автора, ім'я й файли в об'єкт не потрапляють.
 * Бачить кожен, якщо автор дозволив показ (`channel_opt_in`); інакше запит бачить лише його автор (`viewerId`), для решти null,
 * як і для неіснуючого id. Закритий запит повертається (сторінка покаже «Виконавця знайдено»).
 */
export const getPublicRequest = async (id: string, viewerId: string | null): Promise<PublicRequest | null> => {
  const db = getDb();
  const [row] = await db.select().from(requests).where(eq(requests.id, id)).limit(1);
  if (!row || row.hiddenAt !== null) return null;
  const own = viewerId !== null && row.userId === viewerId;
  if (!row.channelOptIn && !own) return null;
  const [tagRows, counts] = await Promise.all([db.select().from(requestTags).where(eq(requestTags.requestId, id)), responseCounts([id])]);
  return {
    id: row.id,
    text: stripContacts(row.text),
    tags: tagRows.map((tag) => ({ id: tag.tagId, label: tag.label })),
    budget: row.budget,
    deadline: isDeadline(row.deadline) ? row.deadline : null,
    deadlineDate: row.deadlineDate,
    cityId: row.cityId,
    status: row.status,
    createdAt: new Date(row.createdAt).toISOString(),
    responseCount: counts.get(id) ?? 0,
    own,
    shared: row.channelOptIn,
  };
};

/** Скільки найновіших чужих запитів бачить карта: пини листати не можна, тож стеля лишається. */
export const MAP_REQUESTS_LIMIT = 200;

/** Відкриті запити інших людей, найновіші першими: для пинів на карті. Стрічка йде курсором (`listOthersOpenSummaries`). */
export const listOthersOpen = async (exceptUserId: string, limit = MAP_REQUESTS_LIMIT) =>
  hydrate(await getDb().select().from(requests).where(and(eq(requests.status, "open"), ne(requests.userId, exceptUserId))).orderBy(desc(requests.createdAt), desc(requests.id)).limit(limit));

/** Лише відкриті запити самої людини: історію закритих для карти не вантажимо. */
export const listOpenOwn = async (userId: string) =>
  hydrate(await getDb().select().from(requests).where(and(eq(requests.userId, userId), eq(requests.status, "open"))).orderBy(desc(requests.createdAt), desc(requests.id)));

/** Легка зведена картка відкритого чужого запиту: з неї рахується ранг стрічки без тексту й файлів. */
export interface OpenSummary {
  id: string;
  cityId: string | null;
  createdAt: number;
  tags: string[];
}

/** Усі відкриті запити інших людей зведеннями: два запити до бази, без IN-списків. */
export const listOthersOpenSummaries = async (exceptUserId: string): Promise<OpenSummary[]> => {
  const db = getDb();
  const open = and(eq(requests.status, "open"), ne(requests.userId, exceptUserId));
  const [rows, tagRows] = await Promise.all([
    db.select({ id: requests.id, cityId: requests.cityId, createdAt: requests.createdAt }).from(requests).where(open),
    db.select({ requestId: requestTags.requestId, tagId: requestTags.tagId }).from(requestTags).innerJoin(requests, eq(requests.id, requestTags.requestId)).where(open),
  ]);
  const tags = new Map<string, string[]>();
  for (const row of tagRows) tags.set(row.requestId, [...(tags.get(row.requestId) ?? []), row.tagId]);
  return rows.map((row) => ({ id: row.id, cityId: row.cityId, createdAt: row.createdAt, tags: tags.get(row.id) ?? [] }));
};

/** Повні відкриті запити за id у порядку списку; зниклі чи закриті пропускаємо. */
export const listOpenByIds = async (ids: string[]): Promise<PublishedRequest[]> => {
  if (ids.length === 0) return [];
  const rows = await inChunks(ids, (chunk) => getDb().select().from(requests).where(and(inArray(requests.id, chunk), eq(requests.status, "open"))));
  const byId = new Map((await hydrate(rows)).map((request) => [request.id, request]));
  return ids.flatMap((id) => byId.get(id) ?? []);
};

/** Чи відкритий запит існує і чий він: потрібно для відгуків. */
export const requestOwner = async (id: string) => {
  const [row] = await getDb().select({ userId: requests.userId, status: requests.status }).from(requests).where(eq(requests.id, id)).limit(1);
  return row ?? null;
};

/** Коротко про запит для сповіщень: автор і текст. */
export const requestBrief = async (id: string) => {
  const [row] = await getDb().select({ userId: requests.userId, text: requests.text, status: requests.status, budget: requests.budget, cityId: requests.cityId }).from(requests).where(eq(requests.id, id)).limit(1);
  return row ?? null;
};

// ───────────── відгуки виконавців ─────────────

const toMine = (row: typeof responses.$inferSelect): MyResponse => ({ price: row.price, days: row.days, message: row.message, createdAt: new Date(row.createdAt).toISOString() });

/** Усі мої відгуки: requestId → відгук. */
export const myResponses = async (userId: string): Promise<Map<string, MyResponse>> => {
  const rows = await getDb().select().from(responses).where(eq(responses.performerUserId, userId));
  return new Map(rows.map((row) => [row.requestId, toMine(row)]));
};

export const saveResponseWithCreation = async (userId: string, requestId: string, value: Omit<MyResponse, "createdAt">) => {
  const candidateId = newId("resp");
  const [row] = await getDb()
    .insert(responses)
    .values({ id: candidateId, requestId, performerUserId: userId, price: value.price, days: value.days, message: value.message, createdAt: Date.now() })
    .onConflictDoUpdate({ target: [responses.requestId, responses.performerUserId], set: { price: value.price, days: value.days, message: value.message } })
    .returning();
  // За одночасних записів лише вставка повертає щойно згенерований id.
  return { response: toMine(row), newResponseId: row.id === candidateId ? row.id : undefined };
};

export const saveResponse = async (userId: string, requestId: string, value: Omit<MyResponse, "createdAt">): Promise<MyResponse> =>
  (await saveResponseWithCreation(userId, requestId, value)).response;

export const removeResponse = async (userId: string, requestId: string) => {
  await getDb().delete(responses).where(and(eq(responses.requestId, requestId), eq(responses.performerUserId, userId)));
};

/** Скільки відгуків на один запит показуємо замовнику; решту (понад стелю) відсікаємо. */
export const RESPONSES_CAP = 200;

/**
 * Справжні відгуки виконавців на запит: хто відповів і що. Для пропозицій замовника.
 * Не більше RESPONSES_CAP, найраніші першими (серед однакових за часом за id), тож вибірка стабільна.
 */
export const responsesTo = async (requestId: string): Promise<{ userId: string; response: MyResponse; status: ResponseStatus }[]> =>
  (await getDb().select().from(responses).where(eq(responses.requestId, requestId)).orderBy(asc(responses.createdAt), asc(responses.id)).limit(RESPONSES_CAP)).map((row) => ({ userId: row.performerUserId, response: toMine(row), status: row.status }));

/** Скільки справжніх відгуків на кожен із запитів. */
export const responseCounts = async (requestIds: string[]): Promise<Map<string, number>> => {
  if (requestIds.length === 0) return new Map();
  const rows = await inChunks(requestIds, (chunk) => getDb().select({ requestId: responses.requestId }).from(responses).where(inArray(responses.requestId, chunk)));
  const counts = new Map<string, number>();
  for (const row of rows) counts.set(row.requestId, (counts.get(row.requestId) ?? 0) + 1);
  return counts;
};
