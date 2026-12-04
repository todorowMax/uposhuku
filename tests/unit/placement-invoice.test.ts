import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { LEGAL_VERSIONS } from "@/lib/legal/config";
import type { InvoiceStatusResponse } from "@/lib/monobank/client";
import { applyInvoiceStatus, createPlacementInvoice, getPendingPlacementInvoice, getPlacementInvoice, getPlacementInvoiceSnapshot } from "@/lib/server/placement-invoice-repo";
import { getPlacement } from "@/lib/server/placement-repo";
import { makeUser, useTestD1 } from "../helpers/d1";

let ctx: Awaited<ReturnType<typeof useTestD1>>;

beforeAll(async () => {
  ctx = await useTestD1();
  for (const id of ["pi-a", "pi-b", "pi-c", "pi-d", "pi-e", "pi-r", "pi-uncertain", "pi-manual", "pi-same", "pi-owner", "pi-other"]) await makeUser(ctx.db, id);
});
afterAll(async () => {
  await ctx.close();
});

const status = (invoiceId: string, state: InvoiceStatusResponse["status"], modifiedDate: string): InvoiceStatusResponse => ({ invoiceId, status: state, amount: 10_000, modifiedDate });
const acceptance = { offerVersion: LEGAL_VERSIONS.offer, offerAcceptedAt: 900 };
const open = (id: string, userId: string, invoiceId: string) => createPlacementInvoice({ id, userId, invoiceId, amount: 100, ...acceptance }, 1_000);

describe("рахунки за розміщення", () => {
  it("success зараховує оплату один раз, повтор і новіша копія success нічого не додають", async () => {
    await open("pin_a", "pi-a", "inv-a");
    const row = await ctx.db.prepare("select offer_version, offer_accepted_at, created_at from placement_invoices where id = ?").bind("pin_a").first();
    expect(row).toEqual({ offer_version: acceptance.offerVersion, offer_accepted_at: 900, created_at: 1_000 });
    expect(await applyInvoiceStatus(status("inv-a", "success", "2026-11-03T10:00:00Z"), 2_000)).toEqual({ credited: true, userId: "pi-a", amount: 100 });
    expect(await applyInvoiceStatus(status("inv-a", "success", "2026-11-03T10:00:00Z"), 2_100)).toMatchObject({ credited: false });
    expect(await applyInvoiceStatus(status("inv-a", "success", "2026-11-03T10:00:05Z"), 2_200)).toMatchObject({ credited: false });
    const placement = await getPlacement("pi-a");
    expect(placement.total).toBe(100);
    expect(placement.payments).toHaveLength(1);
    expect(placement.payments[0].id).toBe("pay_mono_inv-a");
    expect(placement.tier).toBeGreaterThanOrEqual(2);
  });

  it("подія зі старою датою не відкочує статус", async () => {
    await open("pin_b", "pi-b", "inv-b");
    await applyInvoiceStatus(status("inv-b", "processing", "2026-11-03T10:00:10Z"), 2_000);
    await applyInvoiceStatus(status("inv-b", "created", "2026-11-03T10:00:00Z"), 2_100);
    expect((await getPlacementInvoice("pin_b", "pi-b"))?.status).toBe("processing");
    // Запізнілий success зі старою датою теж не рахується: його вже обігнала новіша подія.
    expect(await applyInvoiceStatus(status("inv-b", "success", "2026-11-03T10:00:05Z"), 2_200)).toMatchObject({ credited: false });
    expect((await getPlacement("pi-b")).total).toBe(0);
  });

  it("success тієї самої секунди зараховує оплату один раз після processing", async () => {
    await open("pin_same", "pi-same", "inv-same");
    const modifiedDate = "2026-11-03T10:00:10Z";
    const processing = status("inv-same", "processing", modifiedDate);
    const success = status("inv-same", "success", modifiedDate);
    await applyInvoiceStatus(processing, 2_000);
    expect(await applyInvoiceStatus({ ...success, amount: 5_000 }, 2_100)).toMatchObject({ credited: false });
    expect(await getPlacementInvoice("pin_same", "pi-same")).toMatchObject({ status: "processing" });
    const results = await Promise.all([applyInvoiceStatus(success, 2_200), applyInvoiceStatus(success, 2_200)]);
    expect(results.filter((result) => result?.credited)).toHaveLength(1);
    await applyInvoiceStatus(processing, 2_300);
    expect(await getPlacementInvoice("pin_same", "pi-same")).toMatchObject({ status: "success" });
    expect((await getPlacement("pi-same")).payments).toHaveLength(1);
  });

  it("failure і expired оплату не зараховують, а статус зберігають", async () => {
    await open("pin_c", "pi-c", "inv-c");
    expect(await applyInvoiceStatus(status("inv-c", "failure", "2026-11-03T10:00:00Z"), 2_000)).toMatchObject({ credited: false, userId: "pi-c" });
    expect((await getPlacementInvoice("pin_c", "pi-c"))?.status).toBe("failure");
    expect((await getPlacement("pi-c")).payments).toHaveLength(0);
  });

  it("чужий рахунок (безпечна угода) дає null й нічого не чіпає", async () => {
    expect(await applyInvoiceStatus(status("inv-unknown", "success", "2026-11-03T10:00:00Z"), 2_000)).toBeNull();
  });

  it("сума банку, що не збігається з нашою, не зараховується", async () => {
    await open("pin_d", "pi-d", "inv-d");
    expect(await applyInvoiceStatus({ ...status("inv-d", "success", "2026-11-03T10:00:00Z"), amount: 5_000 }, 2_000)).toMatchObject({ credited: false });
    expect((await getPlacement("pi-d")).total).toBe(0);
    expect(await getPlacementInvoice("pin_d", "pi-d")).toMatchObject({ status: "created" });
  });

  it("старий рахунок без згоди зараховується і повертається", async () => {
    await ctx.db
      .prepare("insert into placement_invoices (id, user_id, invoice_id, amount, status, created_at, updated_at) values (?, ?, ?, ?, ?, ?, ?)")
      .bind("pin_r", "pi-r", "inv-r", 100, "created", 1_000, 1_000)
      .run();
    expect(await getPlacementInvoice("pin_r", "pi-r")).toMatchObject({ status: "created", amount: 100 });
    await applyInvoiceStatus(status("inv-r", "success", "2026-11-03T10:00:00Z"), 2_000);
    expect((await getPlacement("pi-r")).total).toBe(100);
    expect(await applyInvoiceStatus({ ...status("inv-r", "reversed", "2026-11-04T10:00:00Z"), finalAmount: 0 }, 3_000)).toMatchObject({ credited: false });
    expect((await getPlacement("pi-r")).total).toBe(0);
    expect((await getPlacementInvoice("pin_r", "pi-r"))?.status).toBe("reversed");
    const row = await ctx.db.prepare("select offer_version, offer_accepted_at from placement_invoices where id = ?").bind("pin_r").first();
    expect(row).toEqual({ offer_version: null, offer_accepted_at: null });
  });

  it("рахунок бачить лише власник", async () => {
    await open("pin_e", "pi-owner", "inv-e");
    expect(await getPlacementInvoice("pin_e", "pi-owner")).toMatchObject({ status: "created", amount: 100 });
    expect(await getPlacementInvoice("pin_e", "pi-other")).toBeNull();
  });

  it("показує власнику рахунок в обробці раніше за новіший створений", async () => {
    await open("pin_pending_old", "pi-owner", "inv-pending-old");
    await createPlacementInvoice({ id: "pin_pending_new", userId: "pi-owner", invoiceId: "inv-pending-new", amount: 120, ...acceptance }, 2_000);
    await createPlacementInvoice({ id: "pin_created", userId: "pi-owner", invoiceId: "inv-created", amount: 130, ...acceptance }, 3_000);
    await applyInvoiceStatus(status("inv-pending-old", "processing", "2026-11-03T10:00:00Z"));
    await applyInvoiceStatus({ ...status("inv-pending-new", "processing", "2026-11-03T10:00:10Z"), amount: 12_000 });

    expect(await getPendingPlacementInvoice("pi-owner")).toEqual({ id: "pin_pending_new", amount: 120, status: "processing" });
    expect(await getPendingPlacementInvoice("pi-other")).toBeNull();
  });

  it("один рахунок банку записується лише раз", async () => {
    await open("pin_f", "pi-e", "inv-f");
    await expect(open("pin_g", "pi-e", "inv-f")).rejects.toThrow();
  });
});

describe("узгодження статусу та проводки", () => {
  it("порівнює час з мілісекундами та захищає success від нової проміжної події", async () => {
    await open("pin_time", "pi-a", "inv-time");
    await applyInvoiceStatus(status("inv-time", "processing", "2026-11-03T10:00:00Z"));
    await applyInvoiceStatus(status("inv-time", "success", "2026-11-03T10:00:00.900Z"));
    await applyInvoiceStatus(status("inv-time", "processing", "2026-11-03T10:00:01Z"));
    expect(await getPlacementInvoice("pin_time", "pi-a")).toMatchObject({ status: "success" });
  });

  it("паралельні підтвердження зараховують один раз, повне повернення не оживає", async () => {
    await open("pin_race", "pi-a", "inv-race");
    const payment = status("inv-race", "success", "2026-11-03T10:00:00Z");
    const results = await Promise.all([applyInvoiceStatus(payment), applyInvoiceStatus(payment)]);
    expect(results.filter((entry) => entry?.credited)).toHaveLength(1);
    await applyInvoiceStatus({ ...status("inv-race", "reversed", "2026-11-03T10:00:01Z"), finalAmount: 1 });
    expect(await getPlacementInvoice("pin_race", "pi-a")).toMatchObject({ status: "success" });
    expect(await applyInvoiceStatus({ ...status("inv-race", "reversed", "2026-11-03T10:00:02Z"), finalAmount: 0 })).toMatchObject({ reversed: true });
    await applyInvoiceStatus(status("inv-race", "success", "2026-11-03T10:00:03Z"));
    expect(await getPlacementInvoice("pin_race", "pi-a")).toMatchObject({ status: "reversed" });
    expect((await getPlacement("pi-a")).payments.some(({ id }) => id === "pay_mono_inv-race")).toBe(false);
  });

  it("рахунок з наявною проводкою виправляє тільки актуальна звірка; інша подія захищена CAS", async () => {
    await open("pin_recover", "pi-a", "inv-recover");
    const done = status("inv-recover", "success", "2026-11-03T10:00:00Z");
    await applyInvoiceStatus(done);
    const regress = () => ctx.db.prepare("update placement_invoices set status = 'processing', modified_date = '2026-11-03T10:00:01Z' where id = 'pin_recover'").run();
    await regress();
    const local = await getPlacementInvoice("pin_recover", "pi-a");
    if (!local) throw new Error("Missing test invoice");
    const observed = await getPlacementInvoiceSnapshot(local);
    if (!observed) throw new Error("Missing test snapshot");
    await applyInvoiceStatus(status("inv-recover", "success", "2026-11-03T10:00:05Z"));
    expect(await getPlacementInvoice("pin_recover", "pi-a")).toMatchObject({ status: "processing" });
    await ctx.db.prepare("update placement_invoices set updated_at = updated_at + 1 where id = 'pin_recover'").run();
    await applyInvoiceStatus(done, 2_500, observed);
    expect(await getPlacementInvoice("pin_recover", "pi-a")).toMatchObject({ status: "processing" });
    const refreshed = await getPlacementInvoiceSnapshot(local);
    if (!refreshed) throw new Error("Missing test snapshot");
    expect(await applyInvoiceStatus(done, 2_600, refreshed)).toMatchObject({ credited: false });
    expect(await getPlacementInvoice("pin_recover", "pi-a")).toMatchObject({ status: "success" });
    expect((await getPlacement("pi-a")).payments.filter(({ id }) => id === "pay_mono_inv-recover")).toHaveLength(1);
  });
});

it("повторне повернення через банк не віднімає оплату, яку вже компенсували вручну", async () => {
  await open("pin_manual", "pi-manual", "inv-manual");
  await applyInvoiceStatus(status("inv-manual", "success", "2026-11-03T10:00:00Z"), 2_000);
  await ctx.db.prepare("insert into payments (id, user_id, amount, tier_after, created_at) values ('refund_test', 'pi-manual', -100, 1, 2001)").run();
  const before = (await getPlacement("pi-manual")).total;
  const reversed = { ...status("inv-manual", "reversed", "2026-11-03T10:00:02Z"), finalAmount: 0 };
  await applyInvoiceStatus(reversed, 2_500);
  await applyInvoiceStatus(reversed, 2_600);
  expect(await getPlacementInvoice("pin_manual", "pi-manual")).toMatchObject({ status: "reversed" });
  expect((await getPlacement("pi-manual")).total).toBe(before);
});

it.each([{ ccy: 840 }, { finalAmount: 5_000 }])("валюта або зарахована сума банку не збігаються — статус і проводка без змін (%j)", async (incorrect) => {
  const operation = "pin_wrong_" + String(incorrect.ccy ?? incorrect.finalAmount);
  await open(operation, "pi-a", operation);
  expect(await applyInvoiceStatus({ ...status(operation, "success", "2026-11-03T10:00:00Z"), ...incorrect })).toMatchObject({ credited: false });
  expect(await getPlacementInvoice(operation, "pi-a")).toMatchObject({ status: "created" });
});


it("reversed без остаточної суми не видаляє зараховану оплату", async () => {
  await open("pin_uncertain", "pi-uncertain", "inv-uncertain");
  await applyInvoiceStatus(status("inv-uncertain", "success", "2026-11-03T10:00:00Z"), 2_000);
  const event = status("inv-uncertain", "reversed", "2026-11-03T10:00:01Z");
  expect(await applyInvoiceStatus(event, 3_000)).toEqual({ credited: false, userId: "pi-uncertain", amount: 100 });
  expect(await getPlacementInvoice("pin_uncertain", "pi-uncertain")).toMatchObject({ status: "success" });
  expect((await getPlacement("pi-uncertain")).total).toBe(100);
  await applyInvoiceStatus({ ...event, finalAmount: 0 }, 4_000);
  expect(await getPlacementInvoice("pin_uncertain", "pi-uncertain")).toMatchObject({ status: "reversed" });
  expect((await getPlacement("pi-uncertain")).total).toBe(0);
});
