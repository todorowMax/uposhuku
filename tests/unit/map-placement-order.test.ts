import { afterAll, beforeAll, expect, it } from "vitest";
import { GET } from "@/app/api/map/performers/route";
import { LEGAL_VERSIONS } from "@/lib/legal/config";
import type { Performer } from "@/lib/map/types";
import { applyInvoiceStatus, createPlacementInvoice } from "@/lib/server/placement-invoice-repo";
import { addPayment } from "@/lib/server/placement-repo";
import { makeUser, useTestD1 } from "../helpers/d1";
import { publishProfile } from "../helpers/route-fixtures";

let ctx: Awaited<ReturnType<typeof useTestD1>>;

beforeAll(async () => { ctx = await useTestD1(); });
afterAll(async () => { await ctx.close(); });

const mapPeople = async (): Promise<Performer[]> => {
  const response = await GET(new Request("https://findlyfy.test/api/map/performers"));
  expect(response.status).toBe(200);
  const body = await response.json() as { performers: Performer[] };
  return body.performers;
};

it("сортує карту за рівнем, зарахованим залишком та id після доплати й повернення", async () => {
  for (const [id, total] of [["topup", 100], ["p102", 102], ["p104", 104], ["p100", 100],
    ["p103", 103], ["p101", 101], ["higher", 700]] as const) {
    await makeUser(ctx.db, id);
    await publishProfile(id);
    await addPayment(id, total);
  }

  const order = async () => (await mapPeople()).map((person) => person.id);
  const base = ["me-higher", "me-p104", "me-p103", "me-p102", "me-p101", "me-p100", "me-topup"];
  await createPlacementInvoice({
    id: "pin_topup", invoiceId: "inv_topup", userId: "topup", amount: 5, offerVersion: LEGAL_VERSIONS.offer, offerAcceptedAt: 1,
  });
  expect(await order()).toEqual(base);

  const bank = { invoiceId: "inv_topup", amount: 500 };
  await applyInvoiceStatus({ ...bank, status: "success", modifiedDate: "2026-12-10T10:00:00Z" });
  const ranked = await mapPeople();
  expect(ranked.map((person) => person.id)).toEqual(["me-higher", "me-topup", "me-p104", "me-p103", "me-p102", "me-p101", "me-p100"]);
  expect(ranked.map((person) => person.mapPriority)).toEqual([7, 6, 5, 4, 3, 2, 1]);
  expect(ranked.map((person) => person.tier)).toEqual([4, 2, 2, 2, 2, 2, 2]);
  expect(Object.keys(ranked[0]).sort()).toEqual([
    "avatarIndex", "bio", "cityId", "id", "lat", "lng", "mapPriority", "mine", "name", "online", "photo", "specialty", "stats", "tags", "tier", "works",
  ]);

  await applyInvoiceStatus({ ...bank, status: "reversed", finalAmount: 0, modifiedDate: "2026-12-10T11:00:00Z" });
  expect(await order()).toEqual(base);
});
