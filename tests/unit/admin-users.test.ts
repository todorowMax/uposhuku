import { afterAll, beforeAll, expect, it } from "vitest";
import { parseAdminUsersCursor } from "@/lib/admin/users";
import { getAdminUserActivity } from "@/lib/server/admin-user-activity";
import { getAdminStats } from "@/lib/server/admin-stats";
import { listAdminUsers } from "@/lib/server/admin-users";
import { makeUser, makeUsers, useTestD1 } from "../helpers/d1";

let ctx: Awaited<ReturnType<typeof useTestD1>>;
const createdAt = 1_796_201_000_000;
const users = Array.from({ length: 33 }, (_, index) => `org-${String(index).padStart(2, "0")}`);

beforeAll(async () => {
  ctx = await useTestD1();
  await makeUsers(ctx.db, [...users, "demo-test", "team-test", "deleted-test"], createdAt);
  await makeUser(ctx.db, "legacy-test", { createdAt: 123 });
  await ctx.db.batch([
    ctx.db.prepare("update users set deleted_at = ? where id = 'deleted-test'").bind(createdAt),
    ctx.db.prepare("insert into managed_performers (user_id, tier, created_at) values ('team-test', 2, ?)").bind(createdAt),
  ]);
});

afterAll(async () => {
  await ctx?.close();
});

it("читає старі акаунти без повтору за однакового часу, пропускаючи демо, видалені й командні", async () => {
  const first = await listAdminUsers(null);
  expect(first.next).toBe(`${createdAt}:org-03`);
  const second = await listAdminUsers(parseAdminUsersCursor(first.next ?? ""));
  expect(second.next).toBeNull();
  expect([...first.items, ...second.items].map(({ id }) => id)).toEqual([...[...users].reverse(), "legacy-test"]);
  expect(first.items[0]).toEqual({ id: "org-32", name: null, registeredAt: createdAt, published: null, hidden: false, hiddenReason: null });
});

it("розрізняє зараховані оплати за весь час і за 30 днів, виключає демо й команду", async () => {
  const insert = ctx.db.prepare("insert into payments (id, user_id, amount, tier_after, created_at) values (?, ?, ?, 2, ?)");
  await ctx.db.batch([
    insert.bind("pay_mono_old", "legacy-test", 110, 123),
    insert.bind("pay_mono_new", "org-01", 120, createdAt),
    insert.bind("pay_mono_team", "team-test", 500, createdAt),
    insert.bind("pay_mono_demo", "demo-test", 500, createdAt),
    insert.bind("admin_grant", "org-01", 500, createdAt),
  ]);
  const stats = await getAdminStats(createdAt);
  expect(stats.accounts).toEqual({ total: 34, recent: 33 });
  expect(stats.placements).toEqual({ total: 2, uah: 230, recent: 1, recentUah: 120 });
});

it("показує лише метадані розмов і посилання на справу тієї самої пари", async () => {
  const chat = ctx.db.prepare("insert into conversations (id, customer_user_id, performer_id, performer_user_id, created_at, updated_at) values (?, 'org-00', ?, ?, ?, ?)");
  const deal = ctx.db.prepare("insert into deals (id, owner_user_id, request_id, response_id, performer_id, status, data, created_at, updated_at) values (?, ?, 'test', 'test', ?, 'completed', ?, ?, ?)");
  await ctx.db.batch([
    chat.bind("ordinary-chat", "me-org-01", "org-01", 10, 11),
    chat.bind("case-chat", "me-org-02", "org-02", 20, 21),
    deal.bind("other-pair", "org-01", "me-org-00", '{"disputed":true,"conversationId":"ordinary-chat"}', 10, 11),
    deal.bind("wrong-thread", "org-00", "me-org-01", '{"disputed":true,"conversationId":"case-chat"}', 10, 12),
    deal.bind("case-deal", "org-00", "me-org-02", '{"stages":[{"status":"disputed"}]}', 20, 21),
  ]);
  await ctx.db.prepare("insert into messages (id, conversation_id, `from`, text, created_at) values ('test-message', 'ordinary-chat', 'customer', 'test content', 11)").run();
  const activity = await getAdminUserActivity("org-00", null);
  expect(activity.chats).toEqual([
    { id: "case-chat", createdAt: 20, updatedAt: 21, asCustomer: true, caseHref: "/admin/disputes/case-deal" },
    { id: "ordinary-chat", createdAt: 10, updatedAt: 11, asCustomer: true, caseHref: null },
  ]);
  expect(activity.chatCount).toBe(2);
});
