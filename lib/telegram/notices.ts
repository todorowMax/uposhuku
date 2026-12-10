// lib/telegram/notices.ts
//
// Тексти сповіщень у Telegram. Чисті функції: дані → { ключ, текст, кнопка }.
// Ключ не дає повторити те саме й тримає частоту (див. lib/server/notify.ts).
// Усе від людей проходить escapeHtml; контакти з тексту запиту вирізаємо.

import type { NotificationKind } from "@/lib/notification-prefs";
import { formatKop } from "@/lib/deals/price";
import type { FeeReminderTypes } from "@/lib/fees/reminders";
import { dueText } from "@/lib/fees/view";
import { stripContacts } from "@/lib/chat/contacts";
import { escapeHtml, excerpt } from "./texts";

/**
 * Що сталося, без тексту й особистого: з цього будується лист (lib/server/mail.ts). Лише факт, ім'я співрозмовника
 * з профілю чи назва власного запиту (до 60 знаків), і куди відкрити на сайті (`open`, як у `?open=`).
 */
export type EmailEvent =
  | { type: "message"; fromName: string; open: string }
  | { type: "offer"; title: string; open: string }
  | { type: "deal"; action: string; open: string; stageTitle?: string }
  | { type: "renew"; title: string; open: string }
  | { type: "fee"; lead: string; open: string };

export interface Notice {
  kind: NotificationKind;
  /** Унікальний ключ випадку: вікно часу чи стан угоди всередині. */
  key: string;
  /** Текст у HTML-режимі Telegram. */
  html: string;
  /** Кнопка під повідомленням: шлях на сайті, що відкриває потрібну панель. */
  button?: { text: string; path: string };
  /** Лист на пошту, якщо цей випадок його вартий; без поля листа немає. */
  email?: EmailEvent;
}

/** Не частіше разу на 10 хвилин на розмову чи запит: серія повідомлень не має ставати лавиною. */
export const WINDOW_MS = 10 * 60 * 1000;
export const bucket = (now: number, windowMs = WINDOW_MS) => Math.floor(now / windowMs);

/** Шлях із позначками джерела, щоб аналітика бачила, звідки прийшли. */
export const deepLink = (open: string, medium: "bot" | "channel" = "bot") => `/?open=${encodeURIComponent(open)}&utm_source=telegram&utm_medium=${medium}`;

/** Публічна сторінка запиту без входу (кнопка в каналі й сповіщення «під ваші теги»); відгукнутися з неї веде у `/?open=request:<id>`. */
export const requestLink = (requestId: string, medium: "bot" | "channel" = "bot") => `/zapyt/${encodeURIComponent(requestId)}?utm_source=telegram&utm_medium=${medium}`;

const money = (value: number) => new Intl.NumberFormat("uk-UA").format(value).replace(/ /g, " ");

/** `phoneNeeded`: замовник без підтвердженого номера не бачить умов відгуку, лише сам факт і прохання підтвердити номер. */
export const offerNotice = (input: { requestId: string; requestText: string; price: number | null; days: number; now?: number; phoneNeeded?: boolean }): Notice => ({
  kind: "offers",
  key: `offer:${input.requestId}:${bucket(input.now ?? Date.now())}`,
  html: input.phoneNeeded
    ? `Новий відгук на ваш запит «${escapeHtml(excerpt(stripContacts(input.requestText), 60))}». Підтвердіть номер телефону, щоб його переглянути.`
    : `Нова пропозиція на ваш запит «${escapeHtml(excerpt(stripContacts(input.requestText), 60))}»: ${input.price === null ? "ціну обговоримо" : `${money(input.price)} ₴`}, ${input.days} дн.`,
  button: { text: "Переглянути", path: deepLink(`offers:${input.requestId}`) },
  email: { type: "offer", title: excerpt(stripContacts(input.requestText), 60), open: `offers:${input.requestId}` },
});

/**
 * «Ще актуально?»: запит прожив 14 днів, без відповіді за 3 дні він закриється (його можна відновити протягом 7 днів).
 * Ключ містить одержувача й початок строку: після «Так, ще актуально» наступне питання має інший ключ. Вид `offers`: окремого перемикача немає.
 */
export const renewNotice = (input: { requestId: string; userId: string; since: number; title: string }): Notice => ({
  kind: "offers",
  key: `renew:${input.requestId}:${input.userId}:${input.since}`,
  html: `Ще актуально? Ваш запит «${escapeHtml(input.title)}» висить уже 14 днів. Якщо не відповісти за 3 дні, він закриється, його можна буде відновити протягом 7 днів.`,
  button: { text: "Відповісти", path: deepLink(`renew:${input.requestId}`) },
  email: { type: "renew", title: input.title, open: `renew:${input.requestId}` },
});

export const messageNotice = (input: { conversationId: string; toUserId: string; fromName: string; now?: number }): Notice => ({
  kind: "messages",
  key: `msg:${input.conversationId}:${input.toUserId}:${bucket(input.now ?? Date.now())}`,
  html: `Нове повідомлення від <b>${escapeHtml(excerpt(input.fromName, 40))}</b>`,
  button: { text: "Відповісти", path: deepLink(`chat:${input.conversationId}`) },
  // Сповіщення про нове повідомлення містить лише ім’я відправника й посилання на чат.
  email: { type: "message", fromName: excerpt(input.fromName, 40), open: `chat:${input.conversationId}` },
});

/** Що сталося з угодою: дія → текст для іншої сторони. */
export const DEAL_TEXTS: Record<string, string> = {
  proposed: "Вам запропонували угоду.",
  accept: "Виконавець прийняв угоду.",
  decline: "Виконавець відхилив угоду.",
  confirm_paid: "Виконавець підтвердив оплату.",
  deliver: "Виконавець здав етап: перевірте й прийміть роботу.",
  fund: "Замовник оплатив угоду.",
  claim_paid: "Замовник каже, що оплатив: підтвердіть, коли гроші прийдуть.",
  release: "Замовник прийняв роботу.",
  dispute: "Замовник відкрив спір.",
  cancel: "Замовник скасував пропозицію угоди.",
  withdraw: "Виконавець відкликав свою пропозицію угоди.",
  moderator_release: "Модератор розглянув спір: етап виплачується виконавцю.",
  moderator_refund: "Модератор розглянув спір: кошти повертаються замовнику.",
  moderator_partial: "Модератор розглянув спір: виконавцю виплачується частина, решта виконавцю не виплачується.",
  moderator_rework: "Модератор розглянув спір: етап повернуто виконавцю на доопрацювання.",
  paid: "Замовник оплатив етап: кошти заморожено в банку, можна працювати.",
  payout_done: "Етап виплачено виконавцю: банк підтвердив.",
  refund_done: "Кошти за етап повернено замовнику: банк підтвердив.",
  hold_ending: "Холд за етап добігає кінця. Якщо роботу не прийнято й спір не вирішено, банк поверне кошти замовнику.",
  auto_accepted: "Замовник не відповів у строк, роботу прийнято автоматично: етап виплачується виконавцю.",
  hold_expiry_refund: "Етап не здано до кінця холду: кошти повертаються замовнику.",
  escrow_funded: "Замовник вніс кошти в ескроу: можна працювати.",
  escrow_delivered: "Виконавець здав етап в ескроу: перевірте й прийміть роботу в гаманці.",
  escrow_disputed: "За етапом ескроу відкрито спір: рішення ухвалить арбітр.",
  escrow_released: "Етап ескроу виплачено виконавцю.",
  escrow_refunded: "Кошти за етап ескроу повернено замовнику.",
  escrow_review_ended: "Строк перевірки етапу ескроу минув: натисніть «Забрати кошти».",
  escrow_delivery_late: "Виконавець не здав етап ескроу вчасно: натисніть «Повернути кошти».",
  owner_accept: "Замовник прийняв ваші умови угоди.",
  owner_decline: "Замовник відхилив ваші умови угоди.",
  undo_claim: "Замовник скасував позначку про оплату.",
  undo_confirm: "Виконавець скасував позначку про отримання оплати.",
  fee_dispute: "Щодо оплати за етап відкрито спір: його розгляне модератор.",
  fee_dispute_paid: "Модератор розглянув спір щодо оплати: платіж був.",
  fee_dispute_not_paid: "Модератор розглянув спір щодо оплати: платежу не було, етап знову чекає оплати.",
};

/** Про що з угоди пишемо ще й листом: умови запропоновано чи прийнято, роботу прийнято, просять підтвердити оплату. Решта лишається в Telegram і на сайті. */
export const EMAIL_DEAL_ACTIONS: ReadonlySet<string> = new Set(["proposed", "owner_accept", "accept", "release", "auto_accepted", "claim_paid"]);

/** Нагадування по завислій оплаті етапу прямої угоди: замовнику й виконавцю різні слова. */
export type PayReminderRole = "customer" | "performer";

const payReminderAction = (role: PayReminderRole) => `pay_remind_${role}`;

/** Текст нагадування за дією з листа чи ключа; undefined, якщо дія не з нагадувань. */
export const payReminderLead = (action: string, stageTitle: string | undefined): string | undefined => {
  const title = stageTitle ? ` «${stageTitle}»` : "";
  if (action === payReminderAction("customer")) return `Ви оплатили етап${title}? Позначте «Я оплатив(ла)» в угоді.`;
  if (action === payReminderAction("performer")) return `Оплата за етап${title} надійшла? Позначте «Оплату отримано».`;
  return undefined;
};

export const payReminderNotice = (input: { dealId: string; stageId: string; stageTitle: string; number: number; role: PayReminderRole; conversationId?: string }): Notice => {
  const open = input.conversationId ? `chat:${input.conversationId}` : "inbox";
  const action = payReminderAction(input.role);
  const title = excerpt(input.stageTitle, 60);
  return {
    kind: "deals",
    key: `deal:${input.dealId}:${action}:${input.stageId}:${input.number}`,
    html: `Угода: ${escapeHtml(payReminderLead(action, title) ?? "")}`,
    button: { text: "Відкрити", path: deepLink(open) },
    email: { type: "deal", action, open, stageTitle: title },
  };
};

/** `event` відрізняє повтор тієї самої дії (позначка оплати після скасування чи за наступний етап), щоб його не злили з першим. */
export const dealNotice = (input: { dealId: string; action: string; conversationId?: string; event?: string }): Notice | null => {
  const text = DEAL_TEXTS[input.action];
  if (!text) return null;
  // Розмова за угодою невідома з роуту дій: ведемо у список повідомлень, де угода стоїть угорі.
  const open = input.conversationId ? `chat:${input.conversationId}` : "inbox";
  return {
    kind: "deals",
    key: `deal:${input.dealId}:${input.action}${input.event ? `:${input.event}` : ""}`,
    html: `Угода: ${escapeHtml(text)}`,
    button: { text: "Відкрити", path: deepLink(open) },
    ...(EMAIL_DEAL_ACTIONS.has(input.action) ? { email: { type: "deal" as const, action: input.action, open } } : {}),
  };
};

export const matchNotice = (input: { requestId: string; userId: string; text: string; budget?: string | null; place: string }): Notice => ({
  kind: "matching",
  key: `match:${input.requestId}:${input.userId}`,
  html: `Новий запит під ваші теги: «${escapeHtml(excerpt(stripContacts(input.text), 60))}».${input.budget ? ` ${escapeHtml(input.budget)} ·` : ""} ${escapeHtml(input.place)}`,
  button: { text: "Подивитися", path: requestLink(input.requestId) },
});

const FEE_RESTRICT_BEFORE = " Після строку, доки борг не сплачено, не можна буде публікувати запити, створювати й приймати угоди та починати нові розмови.";
const FEE_RESTRICT_AFTER = " Поки борг не сплачено, не можна публікувати запити, створювати й приймати угоди та починати нові розмови.";

const FEE_REMINDER_LEADS: Record<FeeReminderTypes.Stage, (amount: string, day: string) => string> = {
  d14: (amount, day) => `Нагадуємо: комісію платформи ${amount} треба сплатити до ${day}.`,
  d3: (amount, day) => `Строк уже близько: сплатіть комісію платформи ${amount} до ${day}.`,
  due: (amount, day) => `Сьогодні, ${day}, останній день, щоб сплатити комісію платформи ${amount}.`,
  late7: (amount, day) => `Строк оплати комісії платформи минув ${day}. Прострочено ${amount}.`,
};

/** Нагадування про строк оплати комісії. `restricts`: прапорець `fee_restrict` увімкнений для людини, лише тоді згадуємо обмеження. */
export const feeNotice = (input: { userId: string; dueAt: string; stage: FeeReminderTypes.Stage; amountKop: number; restricts: boolean }): Notice => {
  const restriction = input.stage === "late7" ? FEE_RESTRICT_AFTER : FEE_RESTRICT_BEFORE;
  const lead = `${FEE_REMINDER_LEADS[input.stage](formatKop(input.amountKop), dueText(input.dueAt))}${input.restricts ? restriction : ""}`;
  return {
    kind: "deals",
    key: `fee:${input.userId}:${input.dueAt}:${input.stage}`,
    html: escapeHtml(lead),
    button: { text: "Відкрити «Комісія платформи»", path: deepLink("fees") },
    email: { type: "fee", lead, open: "fees" },
  };
};
