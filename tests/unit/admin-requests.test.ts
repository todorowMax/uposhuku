import { afterAll, beforeAll, expect, it } from "vitest";
import { parseAdminRequestsCursor } from "@/lib/admin/requests";
import { getAdminRequestStats, hideRequest, listAdminRequests, unhideRequest } from "@/lib/server/admin-requests";
import { getPublicRequest, reopenRequest } from "@/lib/server/request-repo";
import { makeUsers, useTestD1 } from "../helpers/d1";

let ctx: Awaited<ReturnType<typeof useTestD1>>;
const now = 1_796_300_000_000;

beforeAll(async () => {
  ctx = await useTestD1();
  await makeUsers(ctx.db, ["a-user", "demo-x"], now);
  const insert = ctx.db.prepare("insert into requests (id, user_id, text, status, close_reason, closed_at, channel_opt_in, created_at) values (?, ?, ?, ?, ?, ?, 1, ?)");
  await ctx.db.batch([
    insert.bind("r_open", "a-user", "Потрібен SMM для магазину", "open", null, null, now - 1000),
    insert.bind("r_closed", "a-user", "Сайт-візитка", "closed", null, now - 500, now - 2000),
    insert.bind("r_expired", "a-user", "Логотип 100% новий", "closed", "expired", now - 500, now - 3000),
    insert.bind("r_demo", "demo-x", "Демо", "open", null, null, now - 4000),
  ]);
});

afterAll(async () => {
  await ctx?.close();
});

it("фільтрує за станом і шукає за текстом, не вважаючи % і _ маскою; демо не бачить", async () => {
  expect((await listAdminRequests({ before: null, filter: "all", q: "" })).items.map((item) => item.id)).toEqual(["r_open", "r_closed", "r_expired"]);
  expect((await listAdminRequests({ before: null, filter: "expired", q: "" })).items.map((item) => item.state)).toEqual(["expired"]);
  expect((await listAdminRequests({ before: null, filter: "closed", q: "" })).items.map((item) => item.id)).toEqual(["r_closed"]);
  expect((await listAdminRequests({ before: null, filter: "all", q: "r_open" })).items.map((item) => item.id)).toEqual(["r_open"]);
  expect((await listAdminRequests({ before: null, filter: "all", q: "r_ope" })).items).toEqual([]);
  expect((await listAdminRequests({ before: null, filter: "all", q: "smm" })).items.map((item) => item.id)).toEqual(["r_open"]);
  expect((await listAdminRequests({ before: null, filter: "all", q: "100%" })).items.map((item) => item.id)).toEqual(["r_expired"]);
  expect((await listAdminRequests({ before: null, filter: "all", q: "%" })).items.map((item) => item.id)).toEqual(["r_expired"]);
});

it("шукає кирилицю без урахування регістру", async () => {
  expect((await listAdminRequests({ before: null, filter: "all", q: "сайт" })).items.map((item) => item.id)).toEqual(["r_closed"]);
  expect((await listAdminRequests({ before: null, filter: "all", q: "ЛОГОТИП" })).items.map((item) => item.id)).toEqual(["r_expired"]);
});

it("курсор не повторює рядки", async () => {
  const cursor = parseAdminRequestsCursor(`${now - 1000}:r_open`);
  expect((await listAdminRequests({ before: cursor, filter: "all", q: "" })).items.map((item) => item.id)).toEqual(["r_closed", "r_expired"]);
});

it("ховає запит: закритий, автор не відновить, публічна сторінка 404, повтор 409-подібний", async () => {
  expect(await hideRequest({ id: "r_open", adminEmail: "admin@example.com", reason: "тест" }, now)).toBe("ok");
  expect(await hideRequest({ id: "r_open", adminEmail: "admin@example.com", reason: "ще раз" }, now)).toBe("already");
  expect(await hideRequest({ id: "nope", adminEmail: "admin@example.com", reason: "тест" }, now)).toBe("not_found");
  expect(await getPublicRequest("r_open", "a-user")).toBeNull();
  expect(await reopenRequest("a-user", "r_open", now)).toBe("window_expired");
  const [hidden] = (await listAdminRequests({ before: null, filter: "hidden", q: "" })).items;
  expect(hidden).toMatchObject({ id: "r_open", state: "hidden", hiddenReason: "тест" });
  const stats = await getAdminRequestStats(now);
  expect(stats.byState).toEqual({ open: 0, closed: 1, expired: 1, hidden: 1 });
  expect(stats.total).toBe(3);
});

it("повертає прихований відкритий запит відкритим, закритий закритим", async () => {
  expect(await unhideRequest("r_open", now + 10)).toBe("ok");
  expect(await unhideRequest("r_open", now + 10)).toBe("not_hidden");
  expect((await getPublicRequest("r_open", "a-user"))?.status).toBe("open");
  await hideRequest({ id: "r_closed", adminEmail: "admin@example.com", reason: "тест" }, now);
  await unhideRequest("r_closed", now + 10);
  expect((await getPublicRequest("r_closed", "a-user"))?.status).toBe("closed");
});
