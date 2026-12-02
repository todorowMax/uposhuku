import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { profiles, users } from "@/db/schema";
import { DELETED_NAME } from "@/lib/account/deletion";
import { roleLabel } from "@/lib/chat/display";
import { pendingDocs } from "@/lib/legal/acceptance";
import { LEGAL_VERSIONS } from "@/lib/legal/config";
import { privacySections } from "@/lib/legal/privacy";
import { addSystemMessage, listConversations } from "@/lib/server/chat-repo";
import { getDb } from "@/lib/server/db";
import { recordAcceptance } from "@/lib/server/legal-repo";
import { deleteProfile } from "@/lib/server/profile-repo";
import { makeUser, useTestD1 } from "../helpers/d1";
import { publishProfile } from "../helpers/route-fixtures";

let ctx: Awaited<ReturnType<typeof useTestD1>>;
beforeAll(async () => {
  ctx = await useTestD1();
  await makeUser(ctx.db, "cp-perf");
});
afterAll(async () => {
  await ctx.close();
});

/** Новий замовник із розмовою з виконавцем cp-perf. */
const customerWith = async (id: string, name: string | null = "Олена з акаунта") => {
  await makeUser(ctx.db, id);
  await getDb().update(users).set({ displayName: name }).where(eq(users.id, id));
  await addSystemMessage(id, "cp-perf", "Відгук на «Лендинг»", "req_cp");
  return id;
};
/** Те, що виконавець бачить у розмові з цим замовником. */
const seenByPerformer = async (customer: string) => {
  const [mine] = await listConversations(customer);
  return (await listConversations("cp-perf")).find((item) => item.id === mine.id)!;
};

describe("замовник, який сам виконавець: що бачить співрозмовник", () => {
  it("опублікований профіль: ім'я, фото, спеціальність і посилання з нього", async () => {
    const id = await customerWith("cp-pub", null);
    await publishProfile(id, { name: "Ірина Дизайн" });
    const item = await seenByPerformer(id);
    expect(item.other).toEqual({ name: "Ірина Дизайн", photo: `/api/uploads/photos/${id}/x.jpg`, alsoPerformer: { id: `me-${id}`, specialty: "Розробник" } });
    expect(roleLabel(item)).toBe("замовник · також Розробник");
  });

  it("чернетка й прихований профіль не використовуються: ім'я акаунта, без фото й посилання", async () => {
    const draft = await customerWith("cp-draft");
    await publishProfile(draft, { name: "Секрет", published: false });
    const hidden = await customerWith("cp-hidden", null);
    await publishProfile(hidden, { name: "Секрет" });
    await publishProfile(hidden, { name: "Секрет", published: false });
    expect((await seenByPerformer(draft)).other).toEqual({ name: "Олена з акаунта" });
    expect((await seenByPerformer(hidden)).other).toEqual({ name: "Замовник", nameless: true });
    expect(roleLabel(await seenByPerformer(draft))).toBe("замовник");
  });

  it("видалений профіль і профіль з невідомим містом (його сторінки немає) теж ні", async () => {
    const removed = await customerWith("cp-removed");
    await publishProfile(removed, { name: "Секрет" });
    await deleteProfile(removed);
    const nowhere = await customerWith("cp-nowhere");
    await publishProfile(nowhere, { name: "Секрет" });
    await getDb().update(profiles).set({ cityId: "atlantis" }).where(eq(profiles.userId, nowhere));
    expect((await seenByPerformer(removed)).other).toEqual({ name: "Олена з акаунта" });
    expect((await seenByPerformer(nowhere)).other).toEqual({ name: "Олена з акаунта" });
  });

  it("доки замовник не прийняв редакцію політики про це, профіль не показуємо; прийняв, і він з'являється", async () => {
    const id = "cp-pending";
    await makeUser(ctx.db, id, { accepted: false });
    await getDb().update(users).set({ displayName: "Олена з акаунта" }).where(eq(users.id, id));
    await recordAcceptance({ userId: id, docs: ["terms", "privacy"], versions: { ...LEGAL_VERSIONS, privacy: "2026-11-13" } });
    await addSystemMessage(id, "cp-perf", "Відгук на «Лендинг»", "req_cp");
    await publishProfile(id, { name: "Ірина Дизайн" });
    expect((await seenByPerformer(id)).other).toEqual({ name: "Олена з акаунта" });
    await recordAcceptance({ userId: id, docs: ["privacy"] });
    expect((await seenByPerformer(id)).other.alsoPerformer).toEqual({ id: `me-${id}`, specialty: "Розробник" });
  });

  it("новіша редакція замість тієї самої теж годиться", async () => {
    const id = "cp-later";
    await makeUser(ctx.db, id, { accepted: false });
    await recordAcceptance({ userId: id, docs: ["privacy"], versions: { ...LEGAL_VERSIONS, privacy: "2027-03-01" } });
    await addSystemMessage(id, "cp-perf", "Відгук на «Лендинг»", "req_cp");
    await publishProfile(id, { name: "Пізніша" });
    expect((await seenByPerformer(id)).other.name).toBe("Пізніша");
  });

  it("видалений акаунт лишається «видаленим», навіть якщо рядок профілю ще є", async () => {
    const id = await customerWith("cp-gone");
    await publishProfile(id, { name: "Секрет" });
    await getDb().update(users).set({ deletedAt: Date.now() }).where(eq(users.id, id));
    expect((await seenByPerformer(id)).other).toEqual({ name: DELETED_NAME });
  });

  it("замовник бачить виконавця, як і раніше, а профіль замовника не стає приписком до виконавця", async () => {
    const id = await customerWith("cp-both");
    await publishProfile(id);
    await publishProfile("cp-perf", { name: "Петро" });
    const [item] = await listConversations(id);
    expect(item.other).toEqual({ name: "Петро", photo: "/api/uploads/photos/cp-perf/x.jpg", specialty: "Розробник" });
  });
});

describe("політика конфіденційності про зв'язок ролей", () => {
  it("каже, що бачить виконавець, і вимагає прийняти нову версію", () => {
    const visible = privacySections().find((section) => section.id === "visible")!;
    expect(visible.items.join("\n")).toContain("Якщо ваш профіль виконавця опубліковано, виконавець у розмові з вами бачить");
    expect(pendingDocs({ terms: LEGAL_VERSIONS.terms, privacy: "2026-11-13" })).toEqual([{ doc: "privacy", version: LEGAL_VERSIONS.privacy }]);
  });
});
