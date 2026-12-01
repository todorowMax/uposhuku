// Нагадування про строк оплати комісії: вікна (lib/fees/reminders.ts) і крок tick (lib/server/fee-reminders.ts).
// D1 справжній (miniflare), «зараз» передаємо явно.

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const notify = vi.hoisted(() => vi.fn());
vi.mock("@/lib/server/notify", () => ({ notifyUser: notify, notifyLater: vi.fn() }));
vi.mock("@/lib/telemetry/log", () => ({ logServer: vi.fn(), logServerError: vi.fn(), serverEvent: vi.fn() }));

import { feeDisputes, feeEntries, users } from "@/db/schema";
import { feeReminderStage } from "@/lib/fees/reminders";
import { getDb } from "@/lib/server/db";
import { runFeeReminders } from "@/lib/server/fee-reminders";
import { saveFeatureSetting } from "@/lib/server/features";
import { renderNoticeMail } from "@/lib/server/mail";
import type { Notice } from "@/lib/telegram/notices";
import { seedDeal } from "../helpers/account-fixtures";
import { makeUser, useTestD1 } from "../helpers/d1";
import { eq } from "drizzle-orm";

/** Строк за нарахування IV кварталу 2026: 14 січня 2027, кінець дня за Києвом. */
const DUE = "2027-01-14T21:59:59.999Z";
const ACCRUED = Date.parse("2026-11-20T10:00:00Z");
const at = (day: string) => Date.parse(`${day}T10:00:00Z`);

describe("вікна нагадувань", () => {
  it("за 14 і 3 дні, того дня й через 7 днів за київським календарем", () => {
    const stages = (days: string[]) => days.map((day) => feeReminderStage(DUE, at(day)));
    expect(stages(["2026-12-30", "2026-12-31", "2027-01-10", "2027-01-11", "2027-01-13", "2027-01-14", "2027-01-15", "2027-01-20", "2027-01-21", "2027-03-01"])).toEqual([null, "d14", "d14", "d3", "d3", "due", null, null, "late7", "late7"]);
    // 23:30 за UTC 13 січня це вже 14-те в Києві.
    expect(feeReminderStage(DUE, Date.parse("2027-01-13T23:30:00Z"))).toBe("due");
  });
});

let ctx: Awaited<ReturnType<typeof useTestD1>>;
const PEOPLE = ["rm-debtor", "rm-plain", "rm-paid", "rm-disputed", "rm-gone"];
const accrue = (userId: string, dealId = `deal-${userId}`, amount = 5000) =>
  getDb().insert(feeEntries).values({ id: `acc-${userId}-${dealId}`, userId, kind: "accrual", amount, dealId, stageId: "s1", createdBy: "system", createdAt: ACCRUED });
const sent = () => notify.mock.calls.map(([userId, notice]) => ({ userId: userId as string, notice: notice as Notice }));
const textOf = (userId: string) => sent().filter((item) => item.userId === userId).map((item) => item.notice.html.replace(/\s/g, " "));

beforeAll(async () => {
  ctx = await useTestD1();
  for (const id of PEOPLE) await makeUser(ctx.db, id);
  for (const id of ["rm-debtor", "rm-plain", "rm-paid", "rm-gone"]) await accrue(id);
  await getDb().insert(feeEntries).values({ id: "pay-rm", userId: "rm-paid", kind: "payment", amount: -5000, invoiceId: "inv-rm", createdBy: "system", createdAt: ACCRUED + 1 });
  await getDb().update(users).set({ deletedAt: ACCRUED }).where(eq(users.id, "rm-gone"));
  await seedDeal({ id: "deal-rm-disputed", owner: "rm-disputed", performer: "rm-plain" });
  await accrue("rm-disputed", "deal-rm-disputed");
  await getDb().insert(feeDisputes).values({ id: "rm-dis", dealId: "deal-rm-disputed", stageId: "s1", round: 0, customerUserId: "rm-disputed", openedByUserId: "rm-disputed", side: "customer", reason: "Я не платив за цей етап", createdAt: ACCRUED });
  await saveFeatureSetting({ name: "fee_restrict", setting: { mode: "allowlist", users: ["rm-debtor@example.com"] }, adminEmail: "admin@example.com" });
});
afterAll(async () => {
  await ctx.close();
});
beforeEach(() => notify.mockReset());

describe("крок tick fee_reminders", () => {
  it("нічого, поки до строку далеко", async () => {
    expect(await runFeeReminders(at("2026-12-01"))).toEqual({ sent: 0, errors: 0 });
  });

  it("кожне нагадування один раз; нуль, лише спірний борг і видалений акаунт мовчать; про обмеження лише тим, кому прапорець", async () => {
    expect(await runFeeReminders(at("2027-01-02"))).toEqual({ sent: 2, errors: 0 });
    expect(sent().map((item) => item.userId)).toEqual(["rm-debtor", "rm-plain"]);
    expect(textOf("rm-debtor")[0]).toMatch(/50 ₴ треба сплатити до 14 січня 2027\. Після строку.*не можна буде публікувати/);
    expect(textOf("rm-plain")[0]).toContain("треба сплатити");
    expect(textOf("rm-plain")[0]).not.toContain("не можна");
    notify.mockReset();
    expect(await runFeeReminders(at("2027-01-03"))).toEqual({ sent: 0, errors: 0 });
    for (const day of ["2027-01-12", "2027-01-14", "2027-01-21"]) {
      expect((await runFeeReminders(at(day))).sent, day).toBe(2);
      expect((await runFeeReminders(at(day) + 300_000)).sent, day).toBe(0);
    }
    expect(textOf("rm-debtor").at(-1)).toMatch(/минув 14 січня 2027.*Прострочено 50 ₴.*Поки борг не сплачено/);
  });

  it("лист: тема про комісію, посилання на «Комісія платформи»", async () => {
    await getDb().insert(feeEntries).values({ id: "acc-rm-next", userId: "rm-paid", kind: "accrual", amount: 700, dealId: "next", stageId: "s1", createdBy: "system", createdAt: Date.parse("2027-02-01T10:00:00Z") });
    await runFeeReminders(at("2027-04-14"));
    const notice = sent().find((item) => item.userId === "rm-paid")?.notice as Notice;
    expect(notice.button?.path).toContain("open=fees");
    const mail = renderNoticeMail({ event: notice.email!, held: 0, siteUrl: "https://findlyfy.test", unsubscribeUrl: "https://findlyfy.test/u" });
    expect(mail.subject).toBe("Оплата комісії платформи у Findlyfy");
    expect(mail.text.replace(/\s/g, " ")).toContain("комісію платформи 7 ₴");
    expect(mail.text).toContain("https://findlyfy.test/?open=fees");
  });
});
