import { afterAll, beforeAll, expect, it } from "vitest";
import { hideProfile, isMapBlocked, liftMapBlock } from "@/lib/server/map-removal-repo";
import { listAdminUsers } from "@/lib/server/admin-users";
import { makeUsers, useTestD1 } from "../helpers/d1";

let ctx: Awaited<ReturnType<typeof useTestD1>>;
const now = 1_796_300_000_000;
const admin = { adminUserId: "adm", adminEmail: "admin@example.com" };
const ids = async (filter: "all" | "published" | "unpublished" | "hidden", q = "") => (await listAdminUsers(null, { filter, q })).items.map((item) => item.id);
const published = async (id: string) => (await ctx.db.prepare("select published from profiles where user_id = ?").bind(id).first<{ published: number }>())?.published;

beforeAll(async () => {
  ctx = await useTestD1();
  await makeUsers(ctx.db, ["p-live", "p-draft", "p-none"], now);
  await ctx.db.prepare("update users set display_name = 'Слава Тест' where id = 'p-live'").run();
  const insert = ctx.db.prepare("insert into profiles (user_id, published, updated_at) values (?, ?, ?)");
  await ctx.db.batch([insert.bind("p-live", 1, now), insert.bind("p-draft", 0, now)]);
});

afterAll(async () => {
  await ctx?.close();
});

it("фільтри й пошук людей: опублікований, не опублікований, пошук за ім'ям, % не маска", async () => {
  expect(await ids("published")).toEqual(["p-live"]);
  expect((await ids("unpublished")).sort()).toEqual(["p-draft", "p-none"]);
  expect(await ids("all", "Слав")).toEqual(["p-live"]);
  expect(await ids("all", "%")).toEqual([]);
});

it("ховає профіль із причиною: знімає з карти, блокує публікацію, показує в «Приховані», без грошових записів", async () => {
  expect(await hideProfile({ userId: "p-live", reason: "тестовий", ...admin })).toBe("ok");
  expect(await hideProfile({ userId: "p-live", reason: "ще раз", ...admin })).toBe("already");
  expect(await hideProfile({ userId: "nope", reason: "тест", ...admin })).toBe("missing");
  expect(await published("p-live")).toBe(0);
  expect(await isMapBlocked("p-live")).toBe(true);
  expect(await ids("hidden")).toEqual(["p-live"]);
  expect(await ids("published")).toEqual([]);
  const [row] = (await listAdminUsers(null, { filter: "hidden", q: "" })).items;
  expect(row).toMatchObject({ hidden: true, hiddenReason: "тестовий" });
  expect((await ctx.db.prepare("select count(*) as n from payments").first<{ n: number }>())?.n).toBe(0);
});

it("повернення знімає блок і публікує профіль, що був опублікований; чернетку не публікує", async () => {
  expect(await liftMapBlock("p-live", "admin@example.com")).toBe(true);
  expect(await liftMapBlock("p-live", "admin@example.com")).toBe(false);
  expect(await published("p-live")).toBe(1);
  expect(await ids("hidden")).toEqual([]);
  await hideProfile({ userId: "p-draft", reason: "чернетка", ...admin });
  await liftMapBlock("p-draft", "admin@example.com");
  expect(await published("p-draft")).toBe(0);
});

it("пошук не залежить від регістру кирилиці: «слав» і «СЛАВ» знаходять «Слава Тест»", async () => {
  expect(await ids("all", "слав")).toEqual(["p-live"]);
  expect(await ids("all", "СЛАВ")).toEqual(["p-live"]);
  expect(await ids("all", "тест")).toEqual(["p-live"]);
});
