import { beforeEach, describe, expect, it, vi } from "vitest";

const { calls, fail, run } = vi.hoisted(() => {
  const calls: string[] = [];
  const fail = { step: "" };
  const run = (name: string, value: unknown = null) => async () => {
    calls.push(name);
    if (fail.step === name) throw new Error(`збій ${name}`);
    return value;
  };
  return { calls, fail, run };
});
vi.mock("@/lib/server/deal-sweep", () => ({ runDealSweep: run("sweep", { released: 0 }) }));
vi.mock("@/lib/server/request-lifetime", () => ({ askRenewals: run("ask_renewals", 1), expireUnanswered: run("expire_requests", 0) }));
vi.mock("@/lib/server/realtime", () => ({ pushGlobal: vi.fn() }));
vi.mock("@/lib/server/pay-reminders", () => ({ runPayReminders: run("pay_reminders", { deals: 0, errors: 0 }) }));
vi.mock("@/lib/server/fee-reminders", () => ({ runFeeReminders: run("fee_reminders", { sent: 1, errors: 0 }) }));
vi.mock("@/lib/server/fee-booking", () => ({ bookPendingFees: run("book_fees", { checked: 2, booked: 1 }) }));
vi.mock("@/lib/server/placement-reconcile", () => ({ reconcilePlacementInvoices: run("placement_reconcile", { checked: 1, credited: 0, errors: 0 }) }));
vi.mock("@/lib/server/fee-reconcile", () => ({ reconcileFeeInvoices: run("fee_reconcile", { checked: 1, credited: 1, errors: 0 }) }));
vi.mock("@/lib/telegram/channel", () => ({ postDueRequests: run("post", { posted: 1 }), closeFinishedPosts: run("close", 2), restoreReopenedPosts: run("reopen_posts", 4), syncEditedPosts: run("edit_posts", 1), removeOptedOutPosts: run("remove_posts", { removed: 3, withdrawn: 2 }) }));
vi.mock("@/lib/server/account-retention", () => ({ purgeExpiredRequisites: run("purge_requisites", 2) }));
vi.mock("@/lib/server/tick-cleanup", () => ({
  pruneSessions: run("prune_sessions", 3),
  pruneEmailCodes: run("prune_email_codes", 2),
  pruneReleaseCodes: run("prune_release_codes", 1),
  pruneOrphanAttachments: run("prune_chat_photos", 4),
  pruneOrphanRequestFiles: run("prune_request_files", 5),
}));
vi.mock("@/lib/server/telegram-repo", () => ({ pruneTelegram: run("prune_telegram") }));
vi.mock("@/lib/server/request-draft-link-repo", () => ({ pruneRequestDraftLinks: run("prune_request_draft_links", 1) }));
vi.mock("@/lib/server/db", () => ({ getDb: () => ({ delete: () => ({ where: run("prune_db") }) }) }));
vi.mock("@/lib/telemetry/log", () => ({ logServer: vi.fn() }));

import { POST } from "@/app/api/internal/tick/route";
import { missingTickConfig } from "@/lib/server/tick-config";

const tick = () => POST(new Request("https://findlyfy.test/api/internal/tick", { method: "POST", headers: { authorization: "Bearer test-token" } }));

beforeEach(() => {
  calls.length = 0;
  fail.step = "";
  process.env.INTERNAL_TOKEN = "test-token";
});

describe("/api/internal/tick", () => {
  it("прибирає чернетки окремим кроком, збій не скасовує решту", async () => {
    expect(await (await tick()).json()).toMatchObject({ pruned: { requestDraftLinks: 1 } });
    fail.step = "prune_request_draft_links";
    expect(await (await tick()).json()).toMatchObject({ failed: ["prune_request_draft_links"], pruned: { requestDraftLinks: null, sessions: 3 } });
  });
  it("звірка грошей іде першою", async () => {
    expect((await tick()).status).toBe(200);
    expect(calls[0]).toBe("sweep");
  });

  it("рахунки комісії звіряються після звірки грошей; збій цього кроку не скасовує решту", async () => {
    expect(await (await tick()).json()).toMatchObject({ ok: true, feeInvoices: { checked: 1, credited: 1, errors: 0 } });
    expect(calls.indexOf("fee_reconcile")).toBeGreaterThan(calls.indexOf("sweep"));
    fail.step = "fee_reconcile";
    calls.length = 0;
    const response = await tick();
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ok: false, failed: ["fee_reconcile"], feeInvoices: null });
    expect(calls).toEqual(expect.arrayContaining(["sweep", "pay_reminders", "post", "prune_db"]));
  });

  it("розміщення звіряється окремо, пізніші задачі виконуються після збою", async () => {
    expect(await (await tick()).json()).toMatchObject({ ok: true, placementInvoices: { checked: 1, credited: 0, errors: 0 } });
    expect(calls.indexOf("placement_reconcile")).toBeGreaterThan(calls.indexOf("fee_reconcile"));
    fail.step = "placement_reconcile";
    calls.length = 0;
    expect(await (await tick()).json()).toMatchObject({ ok: false, failed: ["placement_reconcile"], placementInvoices: null });
    expect(calls).toEqual(expect.arrayContaining(["book_fees", "post", "prune_db"]));
  });

  it("нагадування про строк комісії це окремий крок; його збій не скасовує решту", async () => {
    expect(await (await tick()).json()).toMatchObject({ ok: true, feeReminders: { sent: 1 } });
    fail.step = "fee_reminders";
    calls.length = 0;
    expect(await (await tick()).json()).toMatchObject({ ok: false, failed: ["fee_reminders"], feeReminders: null });
    expect(calls).toEqual(expect.arrayContaining(["post", "prune_db"]));
  });

  it("належна комісія записується окремим кроком; його збій не скасовує решту", async () => {
    expect(await (await tick()).json()).toMatchObject({ ok: true, feeBooking: { checked: 2, booked: 1 } });
    fail.step = "book_fees";
    calls.length = 0;
    expect(await (await tick()).json()).toMatchObject({ ok: false, failed: ["book_fees"], feeBooking: null });
    expect(calls).toEqual(expect.arrayContaining(["pay_reminders", "post", "prune_db"]));
  });

  it("строк життя запитів: спершу питання й закриття, потім пости каналу; збій питання не скасовує закриття", async () => {
    fail.step = "ask_renewals";
    const response = await tick();
    expect(await response.json()).toMatchObject({ ok: false, failed: ["ask_renewals"] });
    expect(calls.indexOf("expire_requests")).toBeGreaterThan(-1);
    expect(calls.indexOf("expire_requests")).toBeLessThan(calls.indexOf("post"));
    expect(calls.indexOf("expire_requests")).toBeLessThan(calls.indexOf("close"));
  });

  it("збій нагадувань про оплату не скасовує решту кроків", async () => {
    fail.step = "pay_reminders";
    const response = await tick();
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ok: false, failed: ["pay_reminders"] });
    expect(calls).toEqual(expect.arrayContaining(["sweep", "post", "prune_db"]));
  });

  it("збій поста в Telegram не скасовує решту кроків і не дає 500", async () => {
    fail.step = "post";
    const response = await tick();
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ok: false, failed: ["post"] });
    expect(calls).toEqual(expect.arrayContaining(["sweep", "close", "prune_telegram", "prune_db"]));
  });

  it("пости після правки оновлюються до закриття; збій цього кроку не скасовує решту", async () => {
    const response = await tick();
    expect(await response.json()).toMatchObject({ ok: true, edited: 1, closed: 2 });
    expect(calls.indexOf("edit_posts")).toBeLessThan(calls.indexOf("close"));
    fail.step = "edit_posts";
    calls.length = 0;
    expect(await (await tick()).json()).toMatchObject({ ok: false, failed: ["edit_posts"], edited: null });
    expect(calls).toEqual(expect.arrayContaining(["close", "prune_telegram"]));
  });

  it("пости зі знятою галочкою видаляються до редагування; збій цього кроку не скасовує решту", async () => {
    expect(await (await tick()).json()).toMatchObject({ ok: true, removed: 3, withdrawn: 2 });
    expect(calls.indexOf("remove_posts")).toBeLessThan(calls.indexOf("edit_posts"));
    fail.step = "remove_posts";
    calls.length = 0;
    expect(await (await tick()).json()).toMatchObject({ ok: false, failed: ["remove_posts"], removed: null, withdrawn: null });
    expect(calls).toEqual(expect.arrayContaining(["edit_posts", "close", "prune_telegram"]));
  });

  it("відновлені пости повертаються після закриття; відповідь має reopened, збій кроку не скасовує решту", async () => {
    expect(await (await tick()).json()).toMatchObject({ ok: true, reopened: 4 });
    expect(calls.indexOf("close")).toBeLessThan(calls.indexOf("reopen_posts"));
    fail.step = "reopen_posts";
    calls.length = 0;
    expect(await (await tick()).json()).toMatchObject({ ok: false, failed: ["reopen_posts"], reopened: null });
    expect(calls).toEqual(expect.arrayContaining(["prune_telegram", "prune_db"]));
  });

  it("збій звірки дає 500, але решта кроків виконана", async () => {
    fail.step = "sweep";
    const response = await tick();
    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({ failed: ["sweep"] });
    expect(calls).toEqual(expect.arrayContaining(["post", "close", "prune_telegram"]));
  });

  it("прибирання за строком зберігання йде раз на добу, у вікні після 03:00 UTC", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(Date.UTC(2026, 10, 14, 12, 0));
      await tick();
      expect(calls).not.toContain("purge_requisites");
      vi.setSystemTime(Date.UTC(2026, 10, 14, 3, 2));
      const response = await tick();
      expect(calls).toContain("purge_requisites");
      expect(await response.json()).toMatchObject({ purged: 2 });
      fail.step = "purge_requisites";
      calls.length = 0;
      expect(await (await tick()).json()).toMatchObject({ ok: false, failed: ["purge_requisites"] });
      expect(calls).toEqual(expect.arrayContaining(["sweep", "prune_telegram"]));
    } finally {
      vi.useRealTimers();
    }
  });

  it("прибирання сесій, кодів, фото чату і файлів запитів: кожен крок окремо, збій одного не чіпає решту", async () => {
    expect(await (await tick()).json()).toMatchObject({ ok: true, pruned: { sessions: 3, emailCodes: 2, releaseCodes: 1, chatPhotos: 4, requestFiles: 5 } });
    for (const name of ["prune_sessions", "prune_email_codes", "prune_release_codes", "prune_chat_photos", "prune_request_files"]) {
      fail.step = name;
      calls.length = 0;
      const response = await tick();
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({ ok: false, failed: [name] });
      expect(calls).toEqual(expect.arrayContaining(["sweep", "post", "prune_sessions", "prune_email_codes", "prune_release_codes", "prune_chat_photos", "prune_request_files"]));
    }
  });

  it("без токена 401", async () => {
    expect((await POST(new Request("https://findlyfy.test/api/internal/tick", { method: "POST" }))).status).toBe(401);
  });
});

describe("налаштування cron", () => {
  it("називає відсутні змінні, а не мовчить", () => {
    expect(missingTickConfig({})).toEqual(["INTERNAL_TOKEN", "SITE_URL"]);
    expect(missingTickConfig({ INTERNAL_TOKEN: "x", SITE_URL: " " })).toEqual(["SITE_URL"]);
    expect(missingTickConfig({ INTERNAL_TOKEN: "x", SITE_URL: "https://findlyfy.com" })).toEqual([]);
  });
});
