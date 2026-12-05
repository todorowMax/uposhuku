// lib/server/rate-limit.ts
//
// Обмеження частоти запитів на маршрутах з грошима й особистими даними. Лічильник у D1 (таблиця auth_attempts,
// kind = "rate"), а не в пам'яті воркера: ізоляти не діляться станом. Ключ: назва правила + користувач чи IP.
// Значення правил живуть тут константами; порушення дає 429 у тому ж вигляді, що й вхід.

import { problem } from "@/lib/api/problem";
import { takeAttempt } from "./attempts";
import { getDb } from "./db";

const MINUTE = 60_000;

export interface RateRule {
  max: number;
  windowMs: number;
}

/** Правила за маршрутами: скільки звернень користувача за вікно. */
export const RATE_RULES = {
  draftLinkResolve: { max: 60, windowMs: 10 * MINUTE },
  dealCreate: { max: 20, windowMs: 60 * MINUTE },
  dealAction: { max: 60, windowMs: 10 * MINUTE },
  feeInvoice: { max: 10, windowMs: 60 * MINUTE },
  dealComplaint: { max: 5, windowMs: 60 * MINUTE },
  dealReceipt: { max: 20, windowMs: 10 * MINUTE },
  dealPay: { max: 10, windowMs: 10 * MINUTE },
  dealRequisitesRead: { max: 30, windowMs: 10 * MINUTE },
  requisitesWrite: { max: 10, windowMs: 60 * MINUTE },
  requisitesRead: { max: 60, windowMs: 10 * MINUTE },
  cryptoProof: { max: 10, windowMs: 10 * MINUTE },
  walletChallenge: { max: 10, windowMs: 10 * MINUTE },
  walletVerify: { max: 10, windowMs: 10 * MINUTE },
  escrowSync: { max: 60, windowMs: 10 * MINUTE },
  walletPay: { max: 10, windowMs: 10 * MINUTE },
  payoutApply: { max: 5, windowMs: 60 * MINUTE },
  releaseCode: { max: 5, windowMs: 60 * MINUTE },
  adminDecision: { max: 30, windowMs: 10 * MINUTE },
  adminCaseMessage: { max: 30, windowMs: 10 * MINUTE },
  adminComplaint: { max: 30, windowMs: 10 * MINUTE },
  adminTotp: { max: 10, windowMs: 10 * MINUTE },
  cspReport: { max: 60, windowMs: 10 * MINUTE },
  mapUnsupported: { max: 20, windowMs: 10 * MINUTE },
  // Щедрі для живої людини, але не безмежні: стеля проти скриптів.
  message: { max: 60, windowMs: MINUTE },
  // Мітка прочитання йде при відкритті розмови й з кожним новим повідомленням: ліміт вищий за ліміт відправки.
  conversationRead: { max: 120, windowMs: MINUTE },
  upload: { max: 30, windowMs: 10 * MINUTE },
  phoneStart: { max: 10, windowMs: 60 * MINUTE },
  requestCreate: { max: 10, windowMs: 60 * MINUTE },
  requestEdit: { max: 20, windowMs: 60 * MINUTE },
  responseCreate: { max: 30, windowMs: 60 * MINUTE },
  // Замовник розбирає відгуки: «в обрані», «відхилити», «повернути»; одна дія на відгук, кілька десятків відгуків за годину нормальні.
  responseStatus: { max: 120, windowMs: 60 * MINUTE },
  reviewCreate: { max: 10, windowMs: 60 * MINUTE },
  conversationCreate: { max: 30, windowMs: 60 * MINUTE },
  profileSave: { max: 30, windowMs: 60 * MINUTE },
  legalAccept: { max: 20, windowMs: 60 * MINUTE },
  accountExport: { max: 3, windowMs: 60 * MINUTE },
  accountDelete: { max: 10, windowMs: 60 * MINUTE },
  accountDeleteCode: { max: 5, windowMs: 60 * MINUTE },
} as const satisfies Record<string, RateRule>;

export type RateName = keyof typeof RATE_RULES;

/**
 * Пропускає звернення й резервує його одним атомарним INSERT ... SELECT (lib/server/attempts.ts): облік і перевірка
 * не розходяться при паралельних запитах, ліміт точний. Відмови не пишемо: настирливий клієнт не роздуває таблицю,
 * а вікно ковзає за пропущеними зверненнями, тож після вичікування ліміт знову відкривається. `at` лише для тестів.
 */
export const overLimit = async (name: RateName, subject: string, at = Date.now()): Promise<boolean> => {
  const rule: RateRule = RATE_RULES[name];
  return (await takeAttempt(getDb(), { key: `${name}:${subject}`, kind: "rate", max: rule.max, windowMs: rule.windowMs, at })) === null;
};

/** 429, якщо правило перевищено; null, якщо можна продовжувати. */
export const rateLimited = async (name: RateName, subject: string): Promise<Response | null> =>
  (await overLimit(name, subject)) ? problem(429, "Забагато спроб", "Забагато запитів поспіль. Спробуйте ще раз трохи згодом.", "/problems/rate-limited") : null;
