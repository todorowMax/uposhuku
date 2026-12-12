import { afterEach, beforeEach, expect, it } from "vitest";
import { GET } from "@/app/api/map/performers/route";
import { managedPerformers, payments, placementGrants } from "@/db/schema";
import { getDb } from "@/lib/server/db";
import { LEGAL_VERSIONS } from "@/lib/legal/config";
import type { Performer } from "@/lib/map/types";
import { applyInvoiceStatus, createPlacementInvoice } from "@/lib/server/placement-invoice-repo";
import { makeUser, useTestD1 } from "../helpers/d1";
import { publishProfile } from "../helpers/route-fixtures";

let ctx: Awaited<ReturnType<typeof useTestD1>>;

beforeEach(async () => { ctx = await useTestD1(); });
afterEach(async () => { await ctx.close(); });

const mapPeople = async (): Promise<Performer[]> => {
  const response = await GET(new Request("https://findlyfy.test/api/map/performers"));
  expect(response.status).toBe(200);
  const body = await response.json() as { performers: Performer[] };
  return body.performers;
};

it("сортує карту за рівнем, зарахованим залишком та часом після доплати й повернення", async () => {
  let paidAt = 1;
  for (const [id, total] of [["topup", 100], ["p102", 102], ["p104", 104], ["p100", 100],
    ["p103", 103], ["p101", 101], ["higher", 700]] as const) {
    await makeUser(ctx.db, id);
    await publishProfile(id);
    await getDb().insert(payments).values({ id: "original-" + id, userId: id, amount: total, createdAt: paidAt++, tierAfter: 2 });
  }

  const order = async () => (await mapPeople()).map((person) => person.id);
  const base = ["me-higher", "me-p104", "me-p103", "me-p102", "me-p101", "me-topup", "me-p100"];
  await createPlacementInvoice({
    id: "pin_topup", invoiceId: "inv_topup", userId: "topup", amount: 5, offerVersion: LEGAL_VERSIONS.offer, offerAcceptedAt: 1,
  });
  expect(await order()).toEqual(base);

  const bank = { invoiceId: "inv_topup", amount: 500 };
  await applyInvoiceStatus({ ...bank, status: "success", modifiedDate: "2026-12-10T10:00:00Z" });
  const ranked = await mapPeople();
  expect(ranked.map((person) => person.id)).toEqual(["me-higher", "me-topup", "me-p104", "me-p103", "me-p102", "me-p101", "me-p100"]);
  expect(ranked.map((person) => person.mapPriority)).toEqual([7, 6, 5, 4, 3, 2, 1]);
  expect(ranked.map((person) => person.placementTotal)).toEqual([700, 105, 104, 103, 102, 101, 100]);
  expect(ranked.map((person) => person.tier)).toEqual([4, 2, 2, 2, 2, 2, 2]);
  expect(Object.keys(ranked[0]).sort()).toEqual([
    "avatarIndex", "bio", "cityId", "id", "lat", "lng", "mapPriority", "mine", "name", "online", "photo", "placementTotal", "specialty", "stats", "tags", "tier", "works",
  ]);

  await applyInvoiceStatus({ ...bank, status: "reversed", finalAmount: 0, modifiedDate: "2026-12-10T11:00:00Z" });
  expect(await order()).toEqual(base);
});

it("перевагу дає перше досягнення чинного залишку, а рівний час вирішує id", async () => {
  const fixtures: [string, [number, number][]][] = [
    ["z-first", [[105, 10], [10, 70], [-10, 80]]],
    ["a-later", [[100, 1], [5, 50]]],
    ["c-tie", [[105, 60]]],
    ["b-tie", [[105, 60]]],
    ["grant-only", []],
    ["grant-paid", [[104, 50]]],
    ["team", [[50, 1]]],
  ];
  for (const [userId, entries] of fixtures) {
    await makeUser(ctx.db, userId);
    await publishProfile(userId);
    for (const [amount, createdAt] of entries) {
      await getDb().insert(payments).values({ id: userId + createdAt, userId, amount, createdAt, tierAfter: 2 });
    }
  }
  for (const userId of ["grant-only", "grant-paid"]) {
    await getDb().insert(placementGrants).values({ userId, operationId: userId, reason: "test", tier: 3, actorUserId: "admin", createdAt: 1 });
  }
  await getDb().insert(managedPerformers).values({ userId: "team", tier: 4, createdAt: 1 });

  const people = await mapPeople();
  expect(people.map(({ id }) => id)).toEqual(["me-team", "me-grant-paid", "me-grant-only", "me-z-first", "me-a-later", "me-b-tie", "me-c-tie"]);
  expect(people[0]).not.toHaveProperty("placementTotal");
  expect(people[1].placementTotal).toBe(104);
  expect(people[2]).not.toHaveProperty("placementTotal");
  expect(people.slice(3).map((person) => person.placementTotal)).toEqual([105, 105, 105, 105]);
});

it("залишає профіль у списку, але приховує суму до прийняття оновленої політики", async () => {
  const id = await makeUser(ctx.db, "legacy", { accepted: false });
  await publishProfile(id);
  await getDb().insert(payments).values({ id: "original", userId: id, amount: 105, createdAt: 1, tierAfter: 2 });
  await ctx.db.prepare("insert into legal_acceptances (id, user_id, doc, version, accepted_at, source) values (?, ?, 'privacy', '2026-12-02', 1, 'signup')").bind("old", id).run();
  const people = await mapPeople();
  expect(people).toMatchObject([{ id: "me-legacy", mapPriority: 1 }]);
  expect(people[0]).not.toHaveProperty("placementTotal");
});
