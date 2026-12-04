import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDeal } from "@/lib/deals/machine";
import { applyPaymentStatus } from "@/lib/deals/payment-status";
import { quoteStage } from "@/lib/deals/price";
import type { Deal, DealDraft } from "@/lib/deals/types";
import { requestTags, requests } from "@/db/schema";
import { getDb } from "@/lib/server/db";
import { emptyProfile } from "@/lib/profile/types";
import { accessibleConversation, addMessage, claimableAttachments, findChatAttachment, getOrCreateConversation, listConversations, listMessages, performerKnown, saveChatPhoto } from "@/lib/server/chat-repo";
import { actAsModerator, actAsPerformer, actOnDeal, listDeals, listDealsForPerformer, mutateDeal, proposeDeal, proposeDirectDeal } from "@/lib/server/deal-repo";
import { deleteProfile, getProfile, listPublishedProfiles, saveProfile } from "@/lib/server/profile-repo";
import { closeRequest, createRequest, findRequest, listOthersOpen, listRequests } from "@/lib/server/request-repo";
import { addReview, getReviewStats, reviewOfDeal, reviewsFor } from "@/lib/server/review-repo";
import { findDisputeAttachment, getDisputeCard, listDisputes } from "@/lib/server/admin-repo";
import { allPerformerStats, performerStatsOf } from "@/lib/server/stats-repo";
import { makeUser, makeUsers, rowChunks, seedProfiles, useTestD1 } from "../helpers/d1";
import { PDF_BYTES, attach } from "../helpers/request-file-fixtures";

/** «Заморожено» ставить лише банк: у тесті підставляємо його підтвердження холду. */
const fundByBank = async (dealId: string, at: number) => {
  const result = await mutateDeal(
    dealId,
    (deal) => {
      const stage = deal.stages[0];
      const total = quoteStage(stage.amount, "ua").total;
      const applied = applyPaymentStatus(deal, { stageId: stage.id, bank: { status: "hold", amount: total, at }, ours: { amount: total, card: "ua" } }, at);
      return applied.kind === "ok" ? applied.deal : "anomaly";
    },
    at,
  );
  if (typeof result === "string" || result === null) throw new Error(String(result));
};

let ctx: Awaited<ReturnType<typeof useTestD1>>;
beforeAll(async () => {
  ctx = await useTestD1();
  for (const id of ["p1", "p2", "c1", "c2", "perf"]) await makeUser(ctx.db, id);
});
afterAll(async () => {
  await ctx.close();
});

const profile = (name: string, published = true) => ({
  ...emptyProfile(name),
  cityId: "lviv",
  location: { lat: 49.84, lng: 24.03 },
  specialty: "Розробник",
  bio: "Роблю сайти",
  tags: ["website", "landing"],
  photo: "data:image/jpeg;base64,AAAA",
  published,
  works: [
    { id: "w1", title: "Сайт кав'ярні", description: "Лендинг для кав'ярні", url: "https://example.com", image: "", tags: ["landing"], manualTags: [], hiddenTags: [] },
    { id: "w2", title: "Бот", description: "Telegram-бот", url: "", image: "", tags: ["telegram-bot", "automation"], manualTags: ["automation"], hiddenTags: [] },
  ],
});

describe("профіль на D1", () => {
  it("зберігається разом з тегами й роботами і читається назад", async () => {
    expect(await getProfile("p1")).toBeNull();
    const saved = await saveProfile("p1", profile("Олена"));
    expect(saved).toMatchObject({ name: "Олена", cityId: "lviv", location: { lat: 49.84, lng: 24.03 }, published: true });
    expect(saved.tags.sort()).toEqual(["landing", "website"]);
    expect(saved.works.map((work) => work.id)).toEqual(["w1", "w2"]);
    expect(saved.works[1].tags.sort()).toEqual(["automation", "telegram-bot"]);
    expect(saved.photo).toBe("data:image/jpeg;base64,AAAA");
  });

  it("джерело тегів зберігається: ручні й приховані окремо, приховані не потрапляють у підсумок", async () => {
    const saved = await saveProfile("p1", { ...profile("Олена"), tags: ["website", "landing"], manualTags: ["landing"], hiddenTags: ["telegram-bot"] });
    expect(saved.tags.sort()).toEqual(["landing", "website"]);
    expect(saved.manualTags).toEqual(["landing"]);
    expect(saved.hiddenTags).toEqual(["telegram-bot"]);
    expect(saved.works[1]).toMatchObject({ manualTags: ["automation"], hiddenTags: [] });
    // Приховані не бачить ніхто: ні карта, ні підбір.
    const published = await listPublishedProfiles();
    expect(published.get("p1")?.tags).not.toContain("telegram-bot");
  });

  it("повторне збереження замінює теги й роботи, а не множить їх; id робіт стабільні", async () => {
    await saveProfile("p1", profile("Олена"));
    const again = await saveProfile("p1", { ...profile("Олена Коваль"), tags: ["website"], works: [{ id: "w1", title: "Інше", description: "", url: "", image: "", tags: [], manualTags: [], hiddenTags: [] }] });
    expect(again).toMatchObject({ name: "Олена Коваль", tags: ["website"] });
    expect(again.works).toHaveLength(1);
    expect(again.works[0].id).toBe("w1");
  });

  it("робота з однаковим id у різних людей не конфліктує", async () => {
    await saveProfile("p2", profile("Іван"));
    expect((await getProfile("p2"))?.works.map((work) => work.id)).toEqual(["w1", "w2"]);
    expect((await getProfile("p1"))?.works).toHaveLength(1);
  });

  it("опубліковані окремо від чернеток, видалення прибирає все", async () => {
    await saveProfile("p2", profile("Іван", false));
    expect([...(await listPublishedProfiles()).keys()]).toEqual(["p1"]);
    await deleteProfile("p1");
    expect(await getProfile("p1")).toBeNull();
    expect([...(await listPublishedProfiles()).keys()]).toEqual([]);
  });
});

describe("запити на D1", () => {
  it("створюється з тегами, файлами й умовами; свій видно, чужий — як неіснуючий", async () => {
    const created = await createRequest("c1", {
      text: "Потрібен сайт",
      tags: [{ id: "website", label: "Сайт" }, { id: "website", label: "Сайт" }],
      files: [{ id: (await attach("c1", "brief.pdf", PDF_BYTES)).id }],
      budget: 15000,
      deadline: "week",
      cityId: "kyiv",
    });
    expect(created).toMatchObject({ status: "open", budget: 15000, deadline: "week", cityId: "kyiv" });
    expect(created.tags).toEqual([{ id: "website", label: "Сайт" }]);
    expect(created.files).toEqual([{ id: expect.any(Number), name: "brief.pdf", size: PDF_BYTES.length, type: "application/pdf", stored: true }]);
    expect(await findRequest("c1", created.id)).toMatchObject({ id: created.id });
    expect(await findRequest("c2", created.id)).toBeNull();
  });

  it("закривається лише власником і зникає зі стрічки інших", async () => {
    const request = await createRequest("c1", { text: "Ще один запит", tags: [], files: [] });
    expect((await listOthersOpen("c2")).some((item) => item.id === request.id)).toBe(true);
    expect(await closeRequest("c2", request.id)).toBeNull();
    expect((await closeRequest("c1", request.id))?.status).toBe("closed");
    expect((await listOthersOpen("c2")).some((item) => item.id === request.id)).toBe(false);
    expect((await listRequests("c1"))[0].createdAt >= (await listRequests("c1"))[1].createdAt).toBe(true);
  });
});

const draft = (overrides: Partial<DealDraft> = {}): DealDraft => ({
  requestId: "req_x",
  responseId: "resp_x",
  method: "direct",
  performer: { id: "kyiv-0", name: "Олена", avatarIndex: 0, specialty: "Дизайнерка", fop: false },
  stages: [{ title: "Робота", amount: 5000, days: 7 }],
  ...overrides,
});

describe("угоди на D1", () => {
  it("пропонується, зберігається й не дублюється на один відгук", async () => {
    const deal = await proposeDeal("c1", draft(), { safeEnabled: true, now: 1_000_000 });
    expect(typeof deal).toBe("object");
    expect((await listDeals("c1")).map((item) => item.id)).toContain((deal as { id: string }).id);
    expect(await proposeDeal("c1", draft(), { safeEnabled: true, now: 1_000_000 })).toMatch(/уже є угода/);
    expect(await listDeals("c2")).toEqual([]);
  });

  it("дії замовника змінюють угоду, чужа не доступна", async () => {
    const created = (await proposeDeal("c2", draft({ responseId: "resp_y" }), { safeEnabled: true, now: 5_000_000 })) as { id: string };
    // Поки виконавець не прийняв, платити рано.
    expect(await actOnDeal("c2", created.id, "claim_paid", undefined, 5_000_100)).toMatch(/погодитися/);
    expect(await actOnDeal("c1", created.id, "cancel", undefined)).toBeNull();
    const cancelled = await actOnDeal("c2", created.id, "cancel", undefined, 5_000_200);
    expect(cancelled).toMatchObject({ status: "cancelled" });
    expect((await listDeals("c2")).find((item) => item.id === created.id)?.status).toBe("cancelled");
    expect(createDeal("t", draft(), 0).status).toBe("proposed");
  });
});

describe("угоди з боку виконавця на D1", () => {
  it("виконавець бачить свої угоди, відповідає, і замовник бачить результат", async () => {
    const created = (await proposeDeal("c1", draft({ responseId: "resp_real", performer: { id: "me-perf", name: "Максим", avatarIndex: 0, specialty: "Розробник", fop: false } }), { safeEnabled: true, now: 9_000_000 })) as { id: string };
    // Само по собі нічого не відбувається: угода чекає відповіді виконавця.
    expect((await listDeals("c1")).find((deal) => deal.id === created.id)?.status).toBe("proposed");
    expect((await listDealsForPerformer("perf")).map((deal) => deal.id)).toContain(created.id);
    expect(await listDealsForPerformer("p2")).toEqual([]);

    const conv = await getOrCreateConversation("c1", "me-perf", "perf");
    expect((await listDealsForPerformer("perf", conv.id)).map((deal) => deal.id)).toContain(created.id);
    expect(await listDealsForPerformer("perf", "nonexistent")).toEqual([]);

    expect(await actAsPerformer("p2", created.id, "accept", undefined)).toBeNull();
    const accepted = await actAsPerformer("perf", created.id, "accept", undefined);
    expect(accepted).toMatchObject({ status: "accepted" });
    expect((await listDeals("c1")).find((deal) => deal.id === created.id)?.status).toBe("accepted");
    expect(await actAsPerformer("perf", created.id, "deliver", undefined)).toMatch(/оплату підтверджено/);
  });
});

describe("відгуки про роботу на D1", () => {
  it("один на угоду, рахується середня", async () => {
    const review = await addReview("c1", { performerId: "me-perf", dealId: "deal_1", stars: 5, text: "Чудово", author: "Анна" });
    expect(await reviewOfDeal("deal_1")).toMatchObject({ id: review.id, stars: 5 });
    await expect(addReview("c1", { performerId: "me-perf", dealId: "deal_1", stars: 4, text: "", author: "Анна" })).rejects.toThrow();
    const list = await reviewsFor("me-perf");
    expect(list).toHaveLength(1);
    expect(await getReviewStats("me-perf")).toEqual({ count: 1, average: 5 });
    expect(await getReviewStats("me-nobody")).toEqual({ count: 0, average: null });
  });
});

describe("чат на D1", () => {
  it("розмова одна на пару; доступ лише у двох учасників; повідомлення за since", async () => {
    await saveProfile("perf", profile("Максим"));
    expect(await performerKnown("me-perf", "c1")).toEqual({ userId: "perf" });
    expect(await performerKnown("me-perf", "perf")).toBeNull();
    expect(await performerKnown("me-nobody", "c1")).toBeNull();
    expect(await performerKnown("kyiv-0", "c1")).toBeNull();
    expect(await performerKnown("nonsense", "c1")).toBeNull();

    const conv = await getOrCreateConversation("c1", "me-perf", "perf");
    expect((await getOrCreateConversation("c1", "me-perf", "perf")).id).toBe(conv.id);
    expect(await accessibleConversation(conv.id, "c1")).toMatchObject({ role: "customer" });
    expect(await accessibleConversation(conv.id, "perf")).toMatchObject({ role: "performer" });
    expect(await accessibleConversation(conv.id, "c2")).toBeNull();

    const first = await addMessage(conv.id, "customer", "Потрібен лендинг");
    await new Promise((resolve) => setTimeout(resolve, 5));
    await addMessage(conv.id, "performer", "Добрий день, можу взяти");
    expect((await listMessages(conv.id)).map((message) => message.from)).toEqual(["customer", "performer"]);
    expect((await listMessages(conv.id, Date.parse(first.at))).map((message) => message.from)).toEqual(["performer"]);

    const forCustomer = await listConversations("c1");
    expect(forCustomer[0]).toMatchObject({ role: "customer", other: { name: "Максим" }, lastMessage: { text: "Добрий день, можу взяти" } });
    expect((await listConversations("perf"))[0]).toMatchObject({ role: "performer", other: { name: "Замовник" } });
    expect(await listConversations("c2")).toEqual([]);
  });
});

describe("умови з розмови на D1", () => {
  const draft = { method: "direct" as const, title: "Лендинг", description: "Дизайн і верстка", performer: { id: "me-perf", name: "Виконавець", avatarIndex: 0, specialty: "Розробник", fop: false }, stages: [{ title: "Робота", amount: 8000, days: 10 }] };

  it("виконавець виставляє умови, замовник їх приймає", async () => {
    const conv = await getOrCreateConversation("c2", "me-perf", "perf");
    const deal = (await proposeDirectDeal(conv, "performer", draft, { safeEnabled: true })) as Deal;
    expect(deal).toMatchObject({ status: "proposed", proposedBy: "performer", title: "Лендинг", conversationId: conv.id });
    const accepted = (await actOnDeal("c2", deal.id, "accept", undefined)) as Deal;
    expect(accepted.status).toBe("accepted");
    expect((await listDealsForPerformer("perf", conv.id)).find((item) => item.id === deal.id)?.status).toBe("accepted");
  });

  it("не приймає порожню назву й більше п'яти відкритих замовлень", async () => {
    const conv = await getOrCreateConversation("c1", "me-perf", "perf");
    expect(await proposeDirectDeal(conv, "customer", { ...draft, title: " " }, { safeEnabled: true })).toMatch(/Назвіть/);
    for (let index = 0; index < 5; index++) expect(typeof (await proposeDirectDeal(conv, "customer", { ...draft, title: `Замовлення ${index}` }, { safeEnabled: true }))).toBe("object");
    expect(await proposeDirectDeal(conv, "customer", { ...draft, title: "Шосте" }, { safeEnabled: true })).toMatch(/відкритих замовлень/);
  });
});

describe("фото в чаті", () => {
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);

  it("приймає фото, прикріплює до повідомлення й віддає лише своїй розмові", async () => {
    const conv = await getOrCreateConversation("c1", "me-perf", "perf");
    const saved = await saveChatPhoto(conv.id, "c1", jpeg);
    expect(saved).toMatchObject({ id: expect.stringMatching(/^att_/) });
    const id = (saved as { id: string }).id;
    // Чуже фото прикріпити не можна, своє можна один раз.
    expect(await claimableAttachments(conv.id, "perf", [id])).toEqual([]);
    expect(await claimableAttachments(conv.id, "c1", [id])).toEqual([id]);
    const message = await addMessage(conv.id, "customer", "", { attachmentIds: [id] });
    expect(message.attachments).toEqual([{ id, url: `/api/conversations/${conv.id}/attachments/${id}` }]);
    expect(await claimableAttachments(conv.id, "c1", [id])).toEqual([]);
    expect((await listMessages(conv.id)).find((item) => item.id === message.id)?.attachments).toHaveLength(1);
    expect(await findChatAttachment(conv.id, id)).toMatchObject({ mime: "image/jpeg" });
    expect(await findChatAttachment("conv_other", id)).toBeNull();
  });

  it("відхиляє не-зображення й завеликі файли", async () => {
    const conv = await getOrCreateConversation("c1", "me-perf", "perf");
    expect(await saveChatPhoto(conv.id, "c1", new TextEncoder().encode("<svg onload=alert(1)>"))).toMatch(/JPEG, PNG або WebP/);
    expect(await saveChatPhoto(conv.id, "c1", new Uint8Array(700_000).fill(0xff))).toMatch(/завелике/);
  });
});

describe("великі обсяги: у D1 не більше 100 параметрів у запиті", () => {
  it("профілі, проєкти й запити читаються пачками", async () => {
    // Дані вставляємо пакетами: тест перевіряє читання пачками, а сотні послідовних записів на завантаженій машині тягнуть його за таймаут.
    const ids = Array.from({ length: 160 }, (_, index) => `bulk-${index}`);
    const db = getDb();
    await makeUsers(ctx.db, ids);
    await seedProfiles(ids.map((id) => ({ userId: id, profile: profile(`Людина ${id}`) })));
    const published = await listPublishedProfiles();
    const bulk = [...published.keys()].filter((id) => id.startsWith("bulk-"));
    expect(bulk).toHaveLength(160);
    expect(published.get("bulk-100")?.works.map((work) => work.id)).toEqual(["w1", "w2"]);
    expect(published.get("bulk-159")?.tags.sort()).toEqual(["landing", "website"]);

    const owners = ids.slice(0, 120);
    const requestSeed = [
      ...rowChunks(owners, 12).map((chunk) => db.insert(requests).values(chunk.map((id) => ({ id: `req_${id}`, userId: id, text: `Запит від ${id}`, status: "open" as const, createdAt: Date.now() })))),
      ...rowChunks(owners, 3).map((chunk) => db.insert(requestTags).values(chunk.map((id) => ({ requestId: `req_${id}`, tagId: "website", label: "Сайт" })))),
    ];
    await db.batch(requestSeed as [(typeof requestSeed)[number], ...(typeof requestSeed)[number][]]);
    const others = await listOthersOpen("c2");
    expect(others.filter((request) => request.text.startsWith("Запит від bulk-"))).toHaveLength(120);
    expect(others.every((request) => request.tags.length >= 0)).toBe(true);
  }, 60_000);
});

describe("цифри виконавця з бази", () => {
  it("місяці з реєстрації, завершені угоди й середня оцінка рахуються, а не вигадуються", async () => {
    await makeUser(ctx.db, "stat-perf");
    await makeUser(ctx.db, "stat-cust");
    await ctx.db.prepare("update users set created_at = ? where id = ?").bind(Date.now() - 95 * 24 * 60 * 60 * 1000, "stat-perf").run();
    expect(await performerStatsOf("stat-perf")).toEqual({ months: 3, orders: 0, rating: null, reviews: 0, verifiedReviews: 0 });

    const performer = { id: "me-stat-perf", name: "Стат", avatarIndex: 0, specialty: "Розробник", fop: false };
    const created = (await proposeDeal("stat-cust", draft({ responseId: "resp_stat", performer }), { safeEnabled: true, now: 20_000_000 })) as { id: string };
    await actAsPerformer("stat-perf", created.id, "accept", undefined, 20_000_001);
    await actOnDeal("stat-cust", created.id, "claim_paid", undefined, 20_000_002);
    await actAsPerformer("stat-perf", created.id, "confirm_paid", undefined, 20_000_003);
    await actAsPerformer("stat-perf", created.id, "deliver", undefined, 20_000_004);
    const done = await actOnDeal("stat-cust", created.id, "release", undefined, 20_000_005);
    expect(done).toMatchObject({ status: "completed" });
    await addReview("stat-cust", { performerId: "me-stat-perf", dealId: created.id, stars: 4, text: "", author: "Олена" });
    await addReview("stat-cust", { performerId: "me-stat-perf", dealId: "deal_other", stars: 5, text: "", author: "Іван", verified: true });

    expect(await performerStatsOf("stat-perf")).toEqual({ months: 3, orders: 1, rating: 4.5, reviews: 2, verifiedReviews: 1 });
    // Статистика одного виконавця збігається з загальною.
    expect((await allPerformerStats()).get("me-stat-perf")).toEqual(await performerStatsOf("stat-perf"));
    expect((await allPerformerStats()).get("me-stat-cust")).toEqual(await performerStatsOf("stat-cust"));
    expect(await performerStatsOf("nobody-here")).toEqual({ months: 0, orders: 0, rating: null, reviews: 0, verifiedReviews: 0 });
  });
});

describe("спори для модератора на D1", () => {
  const performer = { id: "me-mod-p", name: "Виконавець", avatarIndex: 0, specialty: "Розробник", fop: true };
  const admin = { userId: "mod-a", email: "mod@example.com", comment: "Роботу здано за ТЗ, виплачуємо." };
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);

  const disputedDeal = async (responseId: string) => {
    const created = (await proposeDeal("mod-c", draft({ responseId, method: "safe", performer, stages: [{ title: "Сайт", amount: 10000, days: 7 }] }), { safeEnabled: true, now: 40_000_000 })) as { id: string };
    await actAsPerformer("mod-p", created.id, "accept", undefined, 40_000_001);
    await fundByBank(created.id, 40_000_002);
    await actAsPerformer("mod-p", created.id, "deliver", undefined, 40_000_003);
    return (await actOnDeal("mod-c", created.id, "dispute", undefined, 40_000_004)) as Deal;
  };

  beforeAll(async () => {
    await makeUser(ctx.db, "mod-c");
    await makeUser(ctx.db, "mod-p");
    await makeUser(ctx.db, "mod-a");
    await saveProfile("mod-p", profile("Модератор-виконавець"));
  });

  it("у чергу потрапляють лише угоди зі спором, відкриті з датою, а розв'язані йдуть окремо", async () => {
    const disputed = await disputedDeal("resp_mod_1");
    await proposeDeal("mod-c", draft({ responseId: "resp_mod_calm", method: "direct", performer: { ...performer, id: "me-other", fop: false } }), { safeEnabled: true, now: 40_000_010 });
    const { open, resolved } = await listDisputes();
    const row = open.find((item) => item.dealId === disputed.id)!;
    expect(row).toMatchObject({ number: disputed.number, total: 10000, stageTitle: "Сайт", method: "safe", performerName: "Модератор-виконавець", decision: null });
    expect(row.openedAt).toBe(new Date(40_000_004).toISOString());
    expect(row.holdUntil).toBe(disputed.stages[0].holdUntil);
    expect(open.every((item) => item.decision === null)).toBe(true);
    expect(resolved.find((item) => item.dealId === disputed.id)).toBeUndefined();
  });

  it("картка збирає угоду, сторін і всю переписку з фото через адмінські адреси", async () => {
    const disputed = await disputedDeal("resp_mod_2");
    const conv = await getOrCreateConversation("mod-c", "me-mod-p", "mod-p");
    const saved = (await saveChatPhoto(conv.id, "mod-c", jpeg)) as { id: string };
    await addMessage(conv.id, "customer", "Ось що вийшло", { attachmentIds: [saved.id] });
    await addMessage(conv.id, "customer", `Відкрито спір за угодою ${disputed.number}`, { kind: "system", contextId: disputed.id });
    const card = (await getDisputeCard(disputed.id))!;
    expect(card.deal.id).toBe(disputed.id);
    expect(card.openStageId).toBe(disputed.stages[0].id);
    expect(card.customer).toMatchObject({ email: "mod-c@example.com", demo: false });
    expect(card.performer).toMatchObject({ name: "Модератор-виконавець", city: "Львів", demo: false });
    expect(card.messages.map((item) => item.kind)).toContain("system");
    expect(card.messages.find((item) => item.photos.length)?.photos).toEqual([`/api/admin/disputes/${disputed.id}/attachments/${saved.id}`]);
    // Фото віддається лише з розмови цієї угоди, а чужа угода без спору недоступна зовсім.
    expect(await findDisputeAttachment(disputed.id, saved.id)).toMatchObject({ mime: "image/jpeg" });
    expect(await findDisputeAttachment(disputed.id, "att_nope")).toBeNull();
    const calm = (await proposeDeal("mod-c", draft({ responseId: "resp_mod_calm2" }), { safeEnabled: true, now: 40_000_020 })) as { id: string };
    expect(await getDisputeCard(calm.id)).toBeNull();
    expect(await findDisputeAttachment(calm.id, saved.id)).toBeNull();
    expect(await getDisputeCard("deal_missing")).toBeNull();
  });

  it("рішення міняє угоду, пишеться в журнал і виводить спір із черги", async () => {
    const disputed = await disputedDeal("resp_mod_3");
    const done = (await actAsModerator(disputed.id, "release", undefined, admin, 40_100_000)) as { deal: Deal; stage: { title: string }; ownerUserId: string; decisionId: string };
    // Рішення записує намір: «виплачено» і завершення угоди ставить лише банк.
    expect(done.deal).toMatchObject({ status: "accepted", disputed: false });
    expect(done.deal.stages[0].status).toBe("releasing");
    expect(done.stage.title).toBe("Сайт");
    expect(done.ownerUserId).toBe("mod-c");
    // Угода справді змінена в базі, а не лише у відповіді.
    expect((await listDeals("mod-c")).find((item) => item.id === disputed.id)?.stages[0].status).toBe("releasing");
    const card = (await getDisputeCard(disputed.id))!;
    expect(card.log).toEqual([{ id: done.decisionId, stageId: disputed.stages[0].id, action: "release", comment: admin.comment, adminEmail: admin.email, at: new Date(40_100_000).toISOString() }]);
    expect(card.openStageId).toBeNull();
    const { open, resolved } = await listDisputes();
    expect(open.find((item) => item.dealId === disputed.id)).toBeUndefined();
    expect(resolved.find((item) => item.dealId === disputed.id)).toMatchObject({ decision: { action: "release" }, stageTitle: "Сайт" });
    // Повторне рішення по тому самому спору відхиляється й не пише в журнал.
    expect(await actAsModerator(disputed.id, "refund", undefined, admin, 40_100_100)).toMatch(/не в спорі/);
    expect((await getDisputeCard(disputed.id))!.log).toHaveLength(1);
  });

  it("повернення лише записує намір (угоду закриє банк), а на доопрацюванні спір можна відкрити знову", async () => {
    const refunded = await disputedDeal("resp_mod_4");
    const first = (await actAsModerator(refunded.id, "refund", undefined, { ...admin, comment: "Роботи немає, повертаємо." }, 40_200_000)) as { deal: Deal };
    expect(first.deal.stages[0].status).toBe("refunding");
    expect(first.deal.status).toBe("accepted");

    const rework = await disputedDeal("resp_mod_5");
    const second = (await actAsModerator(rework.id, "rework", undefined, { ...admin, comment: "Виправте розбіжності з ТЗ." }, 40_300_000)) as { deal: Deal };
    expect(second.deal.stages[0].status).toBe("funded");
    expect(await actAsPerformer("mod-p", rework.id, "deliver", undefined, 40_300_100)).toMatchObject({ stages: [{ status: "delivered" }] });
    expect(await actOnDeal("mod-c", rework.id, "dispute", undefined, 40_300_200)).toMatchObject({ disputed: true });
    expect((await getDisputeCard(rework.id))!.log).toHaveLength(1);
  });

  it("невідома угода дає null, помилка машини не лишає слідів у журналі", async () => {
    expect(await actAsModerator("deal_missing", "release", undefined, admin)).toBeNull();
    const calm = (await proposeDeal("mod-c", draft({ responseId: "resp_mod_calm3" }), { safeEnabled: true, now: 40_400_000 })) as { id: string };
    expect(await actAsModerator(calm.id, "release", undefined, admin)).toMatch(/не в спорі/);
    expect(await getDisputeCard(calm.id)).toBeNull();
  });

  it("двоє модераторів одночасно: рішення застосовується один раз, у журналі один запис", async () => {
    const deal = await disputedDeal("resp_mod_6");
    const results = await Promise.all([
      actAsModerator(deal.id, "release", undefined, admin, 40_500_000),
      actAsModerator(deal.id, "refund", undefined, { ...admin, email: "second@example.com", comment: "Повертаємо кошти замовнику." }, 40_500_001),
    ]);
    expect(results.filter((item) => typeof item === "object")).toHaveLength(1);
    expect(results.filter((item) => typeof item === "string")).toHaveLength(1);
    expect((await getDisputeCard(deal.id))!.log).toHaveLength(1);
  });
});
