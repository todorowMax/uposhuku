// lib/server/phone-repo.ts
//
// Телефон замовника. Зберігаємо лише HMAC номера (lib/phone/hash.ts), маску й час підтвердження; номер у базу й журнал
// не потрапляє. Правила: номер у блок-листі (`phone_blocks`) не підтверджується; на другому живому акаунті теж; «могила»
// видаленого акаунта віддає номер новому акаунту, а з боргом комісії віддає разом із боргом (lib/server/fee-heir.ts).
// Бану користувачів у проєкті немає, тож «заблокований» це блок-лист.

import { and, eq, inArray, ne, sql } from "drizzle-orm";
import { phoneBlocks, users } from "@/db/schema";
import { maskPhone } from "@/lib/phone/format";
import { phoneHash } from "@/lib/phone/hash";
import { logServer } from "@/lib/telemetry/log";
import { getDb } from "./db";
import { featureEnabledFor } from "./features";
import { readVar } from "./env";
import { feeMoveStatements, owingAmong } from "./fee-heir";

export type BindResult = "ok" | "taken" | "blocked" | "locked" | "unavailable";

export interface PhoneStatus {
  verified: boolean;
  mask: string | null;
  verifiedAt: number | null;
}

/** Ключ хешів; без нього телефон не підтверджуємо. Запис у журнал без номера. */
export const phoneKey = (): string | null => {
  const key = readVar("PHONE_HASH_KEY")?.trim();
  if (key) return key;
  logServer({ level: "error", event: "phone_hash_key_missing", message: "PHONE_HASH_KEY не задано: телефон не підтверджується" });
  return null;
};

/**
 * Прив'язує підтверджений номер (E.164) до акаунта. `taken`: хеш у іншого живого акаунта. `blocked`: блок-лист.
 * `locked`: у людини вже підтверджений інший номер, самостійно його не міняємо (інакше боржник перепривʼязав би акаунт і
 * звільнив старий номер). `unavailable`: немає ключа хешу. «Могилу» з цим номером позбавляємо хеша, щоб власник був
 * один; її борг комісії тим самим batch переходить на цей акаунт.
 */
export const bindPhone = async (userId: string, e164: string, now = Date.now()): Promise<BindResult> => {
  const key = phoneKey();
  if (!key) return "unavailable";
  const hash = await phoneHash(e164, key);
  const db = getDb();
  const [own] = await db.select({ hash: users.phoneHash }).from(users).where(eq(users.id, userId)).limit(1);
  if (own?.hash) return own.hash === hash ? "ok" : "locked";
  const [blocked] = await db.select({ hash: phoneBlocks.phoneHash }).from(phoneBlocks).where(eq(phoneBlocks.phoneHash, hash)).limit(1);
  if (blocked) return "blocked";
  const others = await db.select({ id: users.id, deletedAt: users.deletedAt }).from(users).where(and(eq(users.phoneHash, hash), ne(users.id, userId)));
  if (others.some((row) => row.deletedAt === null)) return "taken";
  const graves = others.map((row) => row.id);
  const debtors = await owingAmong(graves);
  const moves = debtors.flatMap((from) => feeMoveStatements({ from, to: userId, key: "phone", now }));
  const bind = db.update(users).set({ phoneHash: hash, phoneMask: maskPhone(e164), phoneVerifiedAt: now }).where(and(eq(users.id, userId), sql`${users.deletedAt} is null`));
  if (graves.length === 0) await bind;
  else await db.batch([db.update(users).set({ phoneHash: null }).where(inArray(users.id, graves)), bind, ...moves]);
  return "ok";
};

export const phoneStatus = async (userId: string): Promise<PhoneStatus> => {
  const [row] = await getDb().select({ mask: users.phoneMask, verifiedAt: users.phoneVerifiedAt }).from(users).where(eq(users.id, userId)).limit(1);
  return { verified: Boolean(row?.verifiedAt), mask: row?.mask ?? null, verifiedAt: row?.verifiedAt ?? null };
};

/** Флаг увімкнений для цієї людини, а номер ще не підтверджено. */
export const isPhoneRequired = async (user: { id: string; email: string }): Promise<boolean> =>
  (await featureEnabledFor("phone_verify", user.email)) && !(await phoneStatus(user.id)).verified;

/** Те саме за самим id, коли під рукою немає сесії (бот). */
export const isPhoneRequiredById = async (userId: string): Promise<boolean> => {
  const [row] = await getDb().select({ email: users.email }).from(users).where(eq(users.id, userId)).limit(1);
  return row ? isPhoneRequired({ id: userId, email: row.email }) : false;
};
