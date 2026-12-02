import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as webhook } from "@/app/api/telegram/webhook/route";
import { getDb } from "@/lib/server/db";
import { telegramSupportTickets, telegramSupportUpdates, telegramUpdates } from "@/db/schema";
import { useTestD1 } from "../helpers/d1";

const secret = "test-webhook-secret";
const forum = { id: -1009876543210, type: "supergroup", is_forum: true };
const operator = 1234;
let ctx: Awaited<ReturnType<typeof useTestD1>>;
let commands: { method: string; args: Record<string, unknown> }[];
let nextThread: number;
let publicForum: boolean;
let failDelivery: boolean;

beforeAll(async () => { ctx = await useTestD1(); });
afterAll(async () => { await ctx.close(); });
beforeEach(async () => {
  commands = [];
  nextThread = 101;
  publicForum = false;
  failDelivery = false;
  vi.stubEnv("TELEGRAM_BOT_TOKEN", "test-bot-token");
  vi.stubEnv("TELEGRAM_WEBHOOK_SECRET", secret);
  vi.stubEnv("TELEGRAM_SUPPORT_CHAT_ID", String(forum.id));
  vi.stubEnv("TELEGRAM_SUPPORT_OPERATOR_IDS", String(operator));
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
    const method = url.split("/").pop() ?? "";
    const args = JSON.parse(String(init.body)) as Record<string, unknown>;
    commands.push({ method, args });
    if (method === "sendMessage" && args.chat_id === forum.id && failDelivery) {
      return Response.json({ ok: false, error_code: 500, description: "Test failure" });
    }
    const result = method === "getChat" ? { ...forum, active_usernames: publicForum ? ["public_group"] : [] }
      : method === "createForumTopic" ? { message_thread_id: nextThread++ } : true;
    return Response.json({ ok: true, result });
  }));
  await getDb().delete(telegramSupportTickets);
  await getDb().delete(telegramSupportUpdates);
  await getDb().delete(telegramUpdates);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const send = (id: number, message: Record<string, unknown>) =>
  webhook(new Request("https://site.test/api/telegram/webhook", {
    method: "POST",
    headers: { "x-telegram-bot-api-secret-token": secret },
    body: JSON.stringify({ update_id: id, message: { date: 1, message_id: id, ...message } }),
  }));

const customer = (id: number, text: string, chatId = 501) =>
  send(id, { from: { id: chatId, is_bot: false }, chat: { id: chatId, type: "private" }, text });

const staff = (id: number, text: string, extra: Record<string, unknown> = {}) =>
  send(id, { chat: forum, from: { id: operator, is_bot: false }, is_topic_message: true, message_thread_id: 101, text, ...extra });

const sent = () => commands.filter(({ method }) => method === "sendMessage").map(({ args }) => args);

describe("Telegram support webhook", () => {
  it("uses one topic per user, escapes text in both directions and closes the old route", async () => {
    await customer(1, "/start support");
    expect(commands.filter(({ method }) => method === "createForumTopic")).toHaveLength(0);
    await customer(2, "<b>допоможіть</b>");
    await customer(2, "<b>допоможіть</b>");
    await customer(3, "ще одне повідомлення");
    await customer(4, "/support", 502);
    await customer(5, "інше звернення", 502);
    await staff(6, "<i>відповідь</i>");
    await staff(7, "/close");
    await staff(8, "відповідь після закриття");
    await customer(9, "/support");
    await customer(10, "нове звернення");
    expect(sent()).toEqual(expect.arrayContaining([
      expect.objectContaining({ chat_id: forum.id, message_thread_id: 101, text: "&lt;b&gt;допоможіть&lt;/b&gt;" }),
      expect.objectContaining({ chat_id: forum.id, message_thread_id: 101, text: "ще одне повідомлення" }),
      expect.objectContaining({ chat_id: forum.id, message_thread_id: 102, text: "інше звернення" }),
      expect.objectContaining({ chat_id: forum.id, message_thread_id: 103, text: "нове звернення" }),
      expect.objectContaining({ chat_id: 501, text: "&lt;i&gt;відповідь&lt;/i&gt;" }),
    ]));
    expect(sent().filter(({ text }) => text === "&lt;b&gt;допоможіть&lt;/b&gt;")).toHaveLength(1);
    expect(sent().some(({ text }) => text === "відповідь після закриття")).toBe(false);
    expect(commands).toContainEqual({ method: "closeForumTopic", args: { chat_id: forum.id, message_thread_id: 101 } });
  });

  it("rejects other groups, other users, unknown topics, bots and anonymous operators", async () => {
    await customer(20, "/support");
    await customer(21, "звернення");
    commands = [];
    await staff(22, "інша група", { chat: { ...forum, id: -1001 } });
    await staff(23, "невідомий оператор", { from: { id: 4321, is_bot: false } });
    await staff(24, "бот", { from: { id: operator, is_bot: true } });
    await staff(25, "анонім", { sender_chat: forum });
    await staff(26, "невідома тема", { message_thread_id: 999 });
    await staff(27, "відсутня тема", { is_topic_message: false });
    expect(commands).toEqual([]);
  });

  it("keeps the existing retry and avoids duplicate topic creation after a delivery failure", async () => {
    await customer(30, "/support");
    failDelivery = true;
    expect((await customer(31, "звернення")).status).toBe(500);
    failDelivery = false;
    expect((await customer(31, "звернення")).status).toBe(200);
    expect(commands.filter(({ method }) => method === "createForumTopic")).toHaveLength(1);
    expect(sent().at(-1)).toMatchObject({ chat_id: forum.id, message_thread_id: 101, text: "звернення" });
  });

  it("deduplicates parallel first messages and concurrent webhook deliveries", async () => {
    await Promise.all([customer(40, "/support"), customer(41, "/support")]);
    const responses = await Promise.all([customer(42, "перше"), customer(42, "перше"), customer(43, "друге")]);
    expect(responses.map(({ status }) => status)).toEqual([200, 200, 200]);
    expect(commands.filter(({ method }) => method === "createForumTopic")).toHaveLength(1);
    expect(sent().filter(({ chat_id }) => chat_id === forum.id).map(({ text }) => text).sort()).toEqual(["друге", "перше"]);
    expect(await getDb().select().from(telegramSupportTickets)).toHaveLength(1);
  });

  it("stays off without an allowlist and refuses to relay into a public forum", async () => {
    vi.stubEnv("TELEGRAM_SUPPORT_OPERATOR_IDS", "");
    await customer(50, "/support");
    await customer(51, "звернення");
    expect(await getDb().select().from(telegramSupportTickets)).toHaveLength(0);
    expect(sent().some(({ chat_id }) => chat_id === forum.id)).toBe(false);
    vi.stubEnv("TELEGRAM_SUPPORT_OPERATOR_IDS", String(operator));
    publicForum = true;
    await customer(52, "/support");
    expect((await customer(53, "звернення")).status).toBe(500);
    expect(commands.some(({ method }) => method === "createForumTopic")).toBe(false);
  });

  it("cancels a draft and asks the customer to split text above Telegram's limit", async () => {
    await customer(60, "/support");
    await customer(61, "/cancel");
    await customer(62, "скасоване звернення");
    await customer(63, "/support");
    await customer(64, "<".repeat(4097));
    expect(commands.some(({ method }) => method === "createForumTopic")).toBe(false);
    expect(sent().at(-1)?.text).toMatch(/задовге/);
  });

  it("lets a customer cancel an active ticket", async () => {
    await customer(70, "/support");
    await customer(71, "активне звернення");
    await customer(72, "/cancel");
    await customer(73, "вже не звернення");
    await staff(74, "вже не відповідь");
    expect(commands).toContainEqual({ method: "closeForumTopic", args: { chat_id: forum.id, message_thread_id: 101 } });
    expect(sent().some(({ text }) => text === "вже не звернення" || text === "вже не відповідь")).toBe(false);
  });
});
