import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const admin = vi.hoisted(() => ({ id: null as string | null }));
vi.mock("@/lib/server/admin", () => ({ getAdmin: async () => admin.id ? { id: admin.id } : null }));
vi.mock("@/lib/server/realtime", () => ({ pushGlobal: vi.fn(), pushUser: vi.fn() }));
vi.mock("@/lib/server/notify", () => ({ notifyLater: vi.fn(), notifyUser: vi.fn() }));
vi.mock("@/lib/telemetry/log", () => ({ logServer: vi.fn(), logServerError: vi.fn(), serverEvent: vi.fn() }));

import { POST } from "@/app/api/admin/case-messages/[dealId]/[kind]/[caseId]/route";
import { chatAttachments, deals, feeDisputes, messages, users } from "@/db/schema";
import { toLines } from "@/lib/chat/client";
import { findDisputeAttachment, getDisputeCard } from "@/lib/server/admin-repo";
import { addMessage, getOrCreateConversation, listConversations, listMessagesPage, markConversationRead } from "@/lib/server/chat-repo";
import { getDb } from "@/lib/server/db";
import { closeComplaint } from "@/lib/server/complaint-repo";
import { sendModeratorMessage } from "@/lib/server/moderator-message-repo";
import { notifyLater } from "@/lib/server/notify";
import { pushUser } from "@/lib/server/realtime";
import { seedComplaint, seedDeal } from "../helpers/account-fixtures";
import { makeUser, useTestD1 } from "../helpers/d1";

let ctx: Awaited<ReturnType<typeof useTestD1>>;
let counter = 0;
const openedAt = "2026-12-03T08:30:00.000Z";
const target = async () => {
  const n = ++counter;
  const [customer, performer, actor] = await Promise.all(
    ["customer", "performer", "moderator"].map((role) => makeUser(ctx.db, `mod-${n}-${role}`)),
  );
  const conversation = await getOrCreateConversation(customer, `me-${performer}`, performer);
  const deal = await seedDeal({ id: `deal-mod-${n}`, owner: customer, performer });
  await seedComplaint(deal.id, customer);
  return { customer, performer, actor, conversation, deal, caseId: `cmp_${deal.id}_open` };
};

const api = (path: { dealId: string; kind: string; caseId: string }, body: Record<string, unknown>, origin = "https://admin.test") => POST(
  new Request("https://admin.test/api/admin/case-messages", {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify(body),
  }),
  { params: Promise.resolve(path) },
);

beforeAll(async () => { ctx = await useTestD1(); });
afterAll(async () => { await ctx.close(); });
beforeEach(() => {
  vi.clearAllMocks();
  admin.id = null;
});

describe("повідомлення підтримки у звичайній розмові", () => {
  it("додає одну спільну репліку, записує автора, а обидва учасники мають незалежне непрочитане", async () => {
    const { customer, performer, actor, conversation, deal, caseId } = await target();
    admin.id = actor;
    const path = { dealId: deal.id, kind: "complaint", caseId };
    const body = { text: "Уточніть дату передачі результату", requestId: crypto.randomUUID(), from: "performer", userId: "fake" };
    const responses = await Promise.all([api(path, body), api(path, body)]);
    expect(responses.map((response) => response.status).sort()).toEqual([200, 201]);
    expect(responses[0].headers.get("cache-control")).toBe("private, no-store");
    const rows = await getDb().select().from(messages).where(eq(messages.conversationId, conversation.id));
    expect(rows).toHaveLength(1);
    const [saved] = rows;
    for (const response of responses) expect(await response.json()).toEqual({ id: saved.id });
    expect(saved).toMatchObject({
      from: "support", moderatorUserId: actor, contextId: deal.id,
      moderatorCaseId: caseId, moderatorRequestId: body.requestId,
    });
    const page = await listMessagesPage(conversation.id);
    expect(page.messages).toEqual([{ id: saved.id, from: "support", text: body.text, at: expect.any(String), contextId: deal.id }]);
    for (const [user, role] of [[customer, "customer"], [performer, "performer"]] as const) {
      expect(toLines(page.messages, role)[0].from).toBe("support");
      expect((await listConversations(user))[0]).toMatchObject({ unread: 1, talked: false, lastHumanMessage: { from: "support" } });
      expect(pushUser).toHaveBeenCalledWith(user, { t: "message", conversationId: conversation.id });
      expect(notifyLater).toHaveBeenCalledWith(user, expect.objectContaining({ html: expect.stringContaining("Підтримка Findlyfy") }));
    }
    expect(pushUser).toHaveBeenCalledTimes(2);
    expect(notifyLater).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(vi.mocked(notifyLater).mock.calls)).not.toContain(body.text);
    await markConversationRead(conversation.id, "customer", rows[0].createdAt);
    expect((await listConversations(customer))[0].unread).toBe(0);
    expect((await listConversations(performer))[0].unread).toBe(1);

    expect((await api(path, { ...body, text: "Інший текст" })).status).toBe(409);
    await closeComplaint(caseId, { email: "mod@example.test", comment: "Завершено" });
    expect((await api(path, body)).status).toBe(200);
    expect((await api(path, { ...body, requestId: crypto.randomUUID() })).status).toBe(409);
  });

  it("відсікає сторонню сесію, інший Origin, чужий кейс і підставлену розмову", async () => {
    const { customer, performer, actor, deal, caseId } = await target();
    const foreign = await target();
    const path = { dealId: deal.id, kind: "complaint", caseId };
    const body = { text: "Уточнення", requestId: crypto.randomUUID() };
    expect((await api(path, body)).status).toBe(404);
    admin.id = actor;
    expect((await api(path, body, "https://other.test")).status).toBe(403);
    expect((await api({ ...path, caseId: foreign.caseId }, body)).status).toBe(409);
    await getDb().update(deals).set({ data: JSON.stringify({ ...deal, conversationId: foreign.conversation.id }) }).where(eq(deals.id, deal.id));
    expect((await api(path, body)).status).toBe(409);
    expect((await getDisputeCard(deal.id))?.conversationId).toBeNull();
    expect((await listConversations(customer))[0].unread).toBe(0);
    expect((await listConversations(performer))[0].unread).toBe(0);
    expect(pushUser).not.toHaveBeenCalled();
  });

  it("приймає поточний спір етапу та відкритий спір щодо комісії і перевіряє статус та акаунти під час запису", async () => {
    const { customer, performer, actor, deal } = await target();
    const stage = deal.stages[0];
    const stageData = { ...deal, stages: [{ ...stage, status: "disputed", disputedAt: openedAt }] };
    await getDb().update(deals).set({ data: JSON.stringify(stageData) }).where(eq(deals.id, deal.id));
    const input = {
      dealId: deal.id, kind: "stage" as const, caseId: stage.id, openedAt,
      moderatorUserId: actor, text: "Уточнення", requestId: crypto.randomUUID(),
    };
    expect(await sendModeratorMessage({ ...input, openedAt: "2026-12-02T08:30:00.000Z" })).toEqual({ status: "unavailable" });
    expect((await sendModeratorMessage(input)).status).toBe("sent");
    await getDb().update(deals).set({ data: JSON.stringify(deal) }).where(eq(deals.id, deal.id));
    expect((await sendModeratorMessage({ ...input, requestId: crypto.randomUUID() })).status).toBe("unavailable");

    const feeCase = { ...input, kind: "fee" as const, caseId: `fee-${deal.id}`, openedAt: undefined, requestId: crypto.randomUUID() };
    await getDb().insert(feeDisputes).values({
      id: feeCase.caseId, dealId: deal.id, stageId: stage.id, round: 1,
      customerUserId: customer, openedByUserId: customer, side: "customer", reason: "Спір", createdAt: 1,
    });
    expect((await sendModeratorMessage(feeCase)).status).toBe("sent");
    await getDb().update(users).set({ deletedAt: 1 }).where(eq(users.id, performer));
    expect((await sendModeratorMessage({ ...feeCase, requestId: crypto.randomUUID() })).status).toBe("unavailable");
  });

  it("повертає звичайну відповідь після мітки повідомлення підтримки", async () => {
    const { actor, conversation, deal, caseId } = await target();
    const supportAt = Date.now() + 1_000;
    await sendModeratorMessage({
      dealId: deal.id, kind: "complaint", caseId, moderatorUserId: actor,
      text: "Уточнення", requestId: crypto.randomUUID(), now: supportAt,
    });
    const reply = await addMessage(conversation.id, "customer", "Надіслав учора");
    const page = await listMessagesPage(conversation.id, { since: supportAt });
    expect(page.messages).toEqual([reply]);
  });

  it("дає доступ до надісланого фото і чека справи, залишаючи чернетку фото приватною", async () => {
    const { customer, conversation, deal } = await target();
    const message = { id: `message-${deal.id}`, from: "customer" as const, conversationId: conversation.id, text: "", createdAt: 1 };
    await getDb().insert(messages).values(message);
    const files = ["photo", "receipt", "draft"].map((type) => ({
      id: `${type}-${deal.id}`, conversationId: conversation.id, uploaderUserId: customer,
      messageId: type === "photo" ? message.id : null, key: "key", mime: "image/webp", bytes: 1, createdAt: 1,
    }));
    await getDb().insert(chatAttachments).values(files);
    await getDb().update(deals).set({
      data: JSON.stringify({ ...deal, stages: [{ ...deal.stages[0], receiptAttachmentId: files[1].id }] }),
    }).where(eq(deals.id, deal.id));
    expect((await findDisputeAttachment(deal.id, files[0].id))?.id).toBe(files[0].id);
    expect((await findDisputeAttachment(deal.id, files[1].id))?.id).toBe(files[1].id);
    expect(await findDisputeAttachment(deal.id, files[2].id)).toBeNull();
  });
});
