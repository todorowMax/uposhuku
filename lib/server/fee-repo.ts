// lib/server/fee-repo.ts
//
// Журнал комісії за фактом на D1 (схему й модель див. db/schema-payments.ts, lib/fees). Нарахування пише
// lib/server/fee-booking.ts, скасування модератором lib/server/fee-dispute-repo.ts, оплату лише підтверджений
// банком success рахунку, а повернення оплати банком (reversed) пише коригування, що повертає борг (`applyFeeInvoiceStatus`).
// Записи ідемпотентні: унікальні індекси для нарахування й оплати, виведений з рахунку id для повернення.
// Цей файл не імпортує deal-repo: той імпортує його.

import { and, desc, eq, inArray, isNull, lt, notInArray, or, sql } from "drizzle-orm";
import { deals, feeDisputes, feeEntries, feeInvoices, users } from "@/db/schema";
import { balanceOf, POSTPAID_FEE_BP } from "@/lib/fees/fees";
import type { FeeTypes } from "@/lib/fees/fees.types";
import { accrualKey, dueDateOf, VOID_ENTRY_PREFIX, type DueEntry } from "@/lib/fees/due";
import type { Deal, DealDraft } from "@/lib/deals/types";
import type { FeeInvoiceStatusResponse, InvoiceStatusResponse } from "@/lib/monobank/client";
import { logPaymentFailure } from "./payment-failure-log";
import { getDb } from "./db";
import { featureEnabledFor } from "./features";

/** Статуси, за яких банк уже обробляє гроші: поки такий рахунок є, другий не створюємо. */
export const PENDING_STATUSES = ["processing", "hold"];
/** Рахунки, чию долю банк ще не вирішив: їх звіряє фоновий прохід і лише вони приймають success тієї самої секунди. */
export const UNFINISHED_STATUSES = ["created", ...PENDING_STATUSES];
/** Скільки останніх рядків віддає рахунок. */
const ENTRIES_LIMIT = 100;

/**
 * Ставка, яку треба записати в нову угоду замовника, або null. Лише для прямого переказу (safe і ескроу комісії за фактом не мають)
 * і лише коли прапорець `postpaid_fee` увімкнений для цього замовника.
 */
export const feeTermsFor = async (customerUserId: string, method: DealDraft["method"]): Promise<{ rateBp: number } | null> => {
  if (method !== "direct") return null;
  const [row] = await getDb().select({ email: users.email }).from(users).where(eq(users.id, customerUserId)).limit(1);
  return (await featureEnabledFor("postpaid_fee", row?.email)) ? { rateBp: POSTPAID_FEE_BP } : null;
};

/**
 * Короткі дані угод для рядків рахунку: номер і назви етапів. Назви лише власнику угоди: у перенесеному з видаленого
 * акаунта борзі (lib/server/fee-heir.ts) лишається тільки номер, бо телефон міг перейти до іншої людини.
 */
const dealLabels = async (userId: string, dealIds: string[]): Promise<Map<string, { number: string; stages: Map<string, string> }>> => {
  if (dealIds.length === 0) return new Map();
  const rows = await getDb().select({ id: deals.id, data: deals.data, ownerUserId: deals.ownerUserId }).from(deals).where(inArray(deals.id, dealIds));
  return new Map(
    rows.map((row) => {
      const deal = JSON.parse(row.data) as Deal;
      const titles = row.ownerUserId === userId ? deal.stages : [];
      return [row.id, { number: deal.number, stages: new Map(titles.map((stage) => [stage.id, stage.title])) }];
    }),
  );
};

/** Ключ нарахування рядка журналу; null для записів без угоди й етапу. */
const keyOf = (row: { dealId: string | null; stageId: string | null; round: number }): string | null => (row.dealId && row.stageId ? accrualKey(row.dealId, row.stageId, row.round) : null);

/** Ключі нарахувань платника, щодо яких відкрито спір. */
const disputedKeys = async (userId: string): Promise<Set<string>> => {
  const rows = await getDb()
    .select({ dealId: feeDisputes.dealId, stageId: feeDisputes.stageId, round: feeDisputes.round })
    .from(feeDisputes)
    .where(and(eq(feeDisputes.customerUserId, userId), eq(feeDisputes.status, "open")));
  return new Set(rows.map((row) => accrualKey(row.dealId, row.stageId, row.round)));
};

/**
 * Увесь журнал людини для балансу й строку (lib/fees/due.ts: `dueDateOf`, `isFeeOverdue`): із позначками повернутої
 * банком оплати, скасованих модератором і спірних нарахувань.
 */
export const feeDueEntries = async (userId: string): Promise<DueEntry[]> => {
  const [rows, disputed] = await Promise.all([getDb().select().from(feeEntries).where(eq(feeEntries.userId, userId)), disputedKeys(userId)]);
  return rows.map((row) => {
    const key = keyOf(row);
    return {
      amountKop: row.amount,
      createdAt: row.createdAt,
      // Додатне коригування з id рахунку це повернута банком оплата: для строку вона не нове нарахування.
      reversal: row.kind === "adjustment" && row.invoiceId !== null && row.amount > 0,
      ...(row.kind === "accrual" && key ? { key, disputed: disputed.has(key) } : {}),
      ...(row.id.startsWith(VOID_ENTRY_PREFIX) && key ? { voids: key } : {}),
    };
  });
};

/** Рахунок людини: баланс і строк (з усього журналу; строк від найстарішого неоплаченого нарахування) та останні рядки. */
export const feeAccount = async (userId: string): Promise<FeeTypes.Account> => {
  const db = getDb();
  // Баланс із усього журналу, а не з останніх 100 рядків: записів на людину небагато (кілька на квартал).
  const amounts = await feeDueEntries(userId);
  const disputed = new Set(amounts.flatMap((entry) => (entry.disputed && entry.key ? [entry.key] : [])));
  const rows = await db.select().from(feeEntries).where(eq(feeEntries.userId, userId)).orderBy(desc(feeEntries.createdAt), desc(feeEntries.id)).limit(ENTRIES_LIMIT);
  const labels = await dealLabels(userId, [...new Set(rows.flatMap((row) => (row.dealId ? [row.dealId] : [])))]);
  const entries = rows.map((row): FeeTypes.EntryView => {
    const label = row.dealId ? labels.get(row.dealId) : undefined;
    return {
      id: row.id,
      kind: row.kind as FeeTypes.EntryKind,
      amountKop: row.amount,
      createdAt: new Date(row.createdAt).toISOString(),
      dealId: row.dealId,
      dealNumber: label?.number ?? null,
      stageTitle: (row.stageId && label?.stages.get(row.stageId)) || null,
      baseKop: row.baseAmount,
      rateBp: row.rateBp,
      note: row.note,
      ...(row.kind === "accrual" && disputed.has(keyOf(row) ?? "") ? { disputed: true } : {}),
    };
  });
  return { balanceKop: balanceOf(amounts), dueAt: dueDateOf(amounts), entries };
};

/** Чи є в людини хоч один запис журналу (потрібно, щоб показати рахунок, коли прапорець уже вимкнули). */
export const hasFeeEntries = async (userId: string): Promise<boolean> =>
  (await getDb().select({ id: feeEntries.id }).from(feeEntries).where(eq(feeEntries.userId, userId)).limit(1)).length > 0;

// ───────────── рахунки Monobank ─────────────

export interface FeeInvoice {
  id: string;
  userId: string;
  invoiceId: string;
  /** Копійки. */
  amount: number;
  status: string;
  /** Коли оплату зараховано; null, поки банк її не підтвердив. */
  paidAt: number | null;
  createdAt: number;
}

const toInvoice = (row: typeof feeInvoices.$inferSelect): FeeInvoice => ({ id: row.id, userId: row.userId, invoiceId: row.invoiceId, amount: row.amount, status: row.status, paidAt: row.paidAt, createdAt: row.createdAt });

/** Наш id рахунку відомий до виклику банку: він іде в `reference` і в `redirectUrl`. */
export const newFeeInvoiceId = () => `fin_${crypto.randomUUID().slice(0, 8)}`;

/** Записує рахунок, який створили в банку. Початковий статус «created»: далі його міняє вебхук. */
export const createFeeInvoice = async (input: { id: string; userId: string; amountKop: number; invoiceId: string }, now = Date.now()): Promise<FeeInvoice> => {
  const row = { id: input.id, userId: input.userId, invoiceId: input.invoiceId, amount: input.amountKop, status: "created", modifiedDate: null, paidAt: null, createdAt: now };
  await getDb().insert(feeInvoices).values(row);
  return toInvoice(row);
};

/** Рахунок бачить лише його власник. */
export const getFeeInvoice = async (id: string, userId: string): Promise<FeeInvoice | null> => {
  const [row] = await getDb().select().from(feeInvoices).where(eq(feeInvoices.id, id)).limit(1);
  return row && row.userId === userId ? toInvoice(row) : null;
};

/** Останній рахунок людини, який банк ще обробляє. Рахунок лише «created» (відкрили сторінку банку й пішли) сюди не входить. */
export const getPendingFeeInvoice = async (userId: string): Promise<FeeTypes.PendingInvoice | null> => {
  const [row] = await getDb()
    .select({ id: feeInvoices.id, amountKop: feeInvoices.amount })
    .from(feeInvoices)
    .where(and(eq(feeInvoices.userId, userId), inArray(feeInvoices.status, PENDING_STATUSES)))
    .orderBy(desc(feeInvoices.createdAt), desc(feeInvoices.id))
    .limit(1);
  return row ?? null;
};

/** Рахунки людини, чию долю банк ще не вирішив, від старіших: перед новим рахунком кожен треба розібрати. */
export const listUnfinishedFeeInvoices = async (userId: string): Promise<FeeInvoice[]> => {
  const rows = await getDb()
    .select()
    .from(feeInvoices)
    .where(and(eq(feeInvoices.userId, userId), inArray(feeInvoices.status, UNFINISHED_STATUSES)))
    .orderBy(feeInvoices.createdAt, feeInvoices.id);
  return rows.map(toInvoice);
};

/**
 * Закриває в нас рахунок, який банк уже не прийме (скасований нами чи прострочений), лише поки він в одному зі
 * статусів `from`. `modifiedDate` не чіпаємо: пізніша подія банку, зокрема success, усе одно застосується.
 */
export const expireFeeInvoice = async (id: string, from: string[]): Promise<void> => {
  await getDb()
    .update(feeInvoices)
    .set({ status: "expired" })
    .where(and(eq(feeInvoices.id, id), inArray(feeInvoices.status, from)));
};

export interface AppliedFeeInvoice {
  /** true лише в тому виклику, який справді записав оплату. */
  credited: boolean;
  userId: string;
  /** Скільки зараховано, копійки (0, коли не в цей виклик). */
  amountKop: number;
}

/**
 * Рядки, які може змінити відповідь без `modifiedDate`: порядок подій за нею не визначити, тож вирішує наш статус.
 * `success` із нашою сумою зараховує будь-який рахунок, крім уже оплаченого чи повернутого; `failure` й `expired`
 * закривають лише незавершений; `processing` і `hold` рухають лише `created`; `reversed` повторювати безпечно, бо
 * коригування має сталий id. null: така відповідь нічого не міняє.
 */
const undatedTarget = (status: FeeInvoiceStatusResponse["status"], confirmsPayment: boolean, id: string) => {
  const own = eq(feeInvoices.id, id);
  if (status === "reversed") return own;
  if (confirmsPayment) return and(own, notInArray(feeInvoices.status, ["success", "reversed"]));
  if (status === "failure" || status === "expired") return and(own, inArray(feeInvoices.status, UNFINISHED_STATUSES));
  if (PENDING_STATUSES.includes(status)) return and(own, eq(feeInvoices.status, "created"));
  return null;
};

/**
 * Рядки, які може змінити подія з `modifiedDate`: новіша за збережену, а за однакової лише кінець незавершеного.
 * Підсумки назад не повертаються, хай яка дата: повернутий рахунок не стає оплаченим, а `success` і `reversed` не
 * змінює жодна проміжна подія чи відмова. Дата не рятує, бо відповідь без неї збережену дату не посуває.
 */
const datedTarget = ({ status, modifiedDate }: InvoiceStatusResponse, confirmsPayment: boolean, id: string) => {
  const closes = confirmsPayment || status === "failure" || status === "expired";
  const sameSecondClose = closes ? and(eq(feeInvoices.modifiedDate, modifiedDate), inArray(feeInvoices.status, UNFINISHED_STATUSES)) : undefined;
  const kept = status === "reversed" ? [] : status === "success" ? ["reversed"] : ["success", "reversed"];
  const newer = or(isNull(feeInvoices.modifiedDate), lt(feeInvoices.modifiedDate, modifiedDate), sameSecondClose);
  return and(eq(feeInvoices.id, id), notInArray(feeInvoices.status, kept), newer);
};

const findFeeInvoiceByProviderId = async (invoiceId: string) =>
  (await getDb().select().from(feeInvoices).where(eq(feeInvoices.invoiceId, invoiceId)).limit(1))[0];

/**
 * Застосовує статус від банку (вебхук чи звірка). null, якщо рахунок не комісійний. Подія, старіша за збережену,
 * нічого не міняє; за однакової `modifiedDate` приймаємо лише кінець незавершеного рахунку: оплату з сумою банку,
 * що збігається з нашою, або `failure` чи `expired`, інакше такий рахунок замикав би оплату. Оплату в журнал пише лише `success` із такою сумою, на фактичну суму (`finalAmount`,
 * інакше `amount`). `reversed` зарахованого рахунку пише коригування на ту саму суму, а оплату в журналі лишає.
 * Інші статуси лише оновлюють рахунок. Запис у журнал і оновлення статусу йдуть одним batch, а повтор спиняють
 * унікальний індекс оплати по `invoice_id` та id повернення, виведений з рахунку. Відповідь без `modifiedDate` (лише
 * зі звірки) застосовується за правилами `undatedTarget`, `success` із чужою сумою нічого не міняє, збережена дата
 * лишається.
 */
export const applyFeeInvoiceStatus = async (status: FeeInvoiceStatusResponse, now = Date.now()): Promise<AppliedFeeInvoice | null> => {
  const row = await findFeeInvoiceByProviderId(status.invoiceId);
  return row ? applyKnownFeeInvoiceStatus(row, status, now) : null;
};

export const applyFeeWebhookStatus = async (status: FeeInvoiceStatusResponse): Promise<AppliedFeeInvoice | null> => {
  const now = Date.now();
  let row: Awaited<ReturnType<typeof findFeeInvoiceByProviderId>> | undefined;
  try {
    row = await findFeeInvoiceByProviderId(status.invoiceId);
    return row ? await applyKnownFeeInvoiceStatus(row, status, now) : null;
  } catch (error) {
    logPaymentFailure("fee_webhook_failed", row ?? { id: null, userId: null }, error);
    throw new Error("Не вдалося обробити вебхук комісії");
  }
};

const applyKnownFeeInvoiceStatus = async (
  row: typeof feeInvoices.$inferSelect,
  status: FeeInvoiceStatusResponse,
  now: number,
): Promise<AppliedFeeInvoice> => {
  const db = getDb();
  const idle = { credited: false, userId: row.userId, amountKop: 0 };
  const confirmsPayment = status.status === "success" && status.amount === row.amount;
  // Перевіряємо рядок під час запису: після читання його міг оновити вебхук або звірка.
  const { modifiedDate } = status;
  const canApply = modifiedDate === undefined ? undatedTarget(status.status, confirmsPayment, row.id) : datedTarget({ ...status, modifiedDate }, confirmsPayment, row.id);
  if (!canApply) return idle;
  // `modifiedDate: undefined` drizzle у запит не бере, тож відповідь без дати не стирає збережену.
  const update = db
    .update(feeInvoices)
    .set({ status: status.status, modifiedDate, ...(confirmsPayment ? { paidAt: now } : {}) })
    .where(canApply);
  if (status.status === "reversed") {
    // Ненульовий залишок означає, що повернули не все, а точну суму повернення ми з відповіді банку не перевіряли:
    // журнал не чіпаємо, коригування робить людина.
    if (status.finalAmount) {
      logPaymentFailure("fee_partial_reversal", row);
      await update;
      return idle;
    }
    // Рядок вставляється, лише коли є зарахована оплата цього рахунку й подія ще застосовна.
    const correction = db
      .insert(feeEntries)
      .select(
        db
          .select({
            id: sql<string>`${`fee_rev_${row.invoiceId}`}`.as("id"),
            userId: feeEntries.userId,
            kind: sql<string>`${"adjustment"}`.as("kind"),
            amount: sql<number>`-${feeEntries.amount}`.as("amount"),
            dealId: feeEntries.dealId,
            stageId: feeEntries.stageId,
            round: feeEntries.round,
            rateBp: feeEntries.rateBp,
            baseAmount: feeEntries.baseAmount,
            invoiceId: feeEntries.invoiceId,
            note: sql<string>`${"Банк повернув оплату"}`.as("note"),
            createdBy: sql<string>`${"system"}`.as("created_by"),
            createdAt: sql<number>`${now}`.as("created_at"),
          })
          .from(feeEntries)
          .innerJoin(feeInvoices, eq(feeInvoices.invoiceId, feeEntries.invoiceId))
          .where(and(eq(feeEntries.kind, "payment"), canApply)),
      )
      .onConflictDoNothing();
    await db.batch([correction, update]);
    return idle;
  }
  if (!confirmsPayment) {
    await update;
    return idle;
  }
  const amountKop = status.finalAmount ?? status.amount;
  const entry = db
    .insert(feeEntries)
    .select(
      db
        .select({
          id: sql<string>`${`fee_${crypto.randomUUID().slice(0, 12)}`}`.as("id"),
          userId: feeInvoices.userId,
          kind: sql<string>`${"payment"}`.as("kind"),
          amount: sql<number>`${-amountKop}`.as("amount"),
          dealId: sql<null>`NULL`.as("deal_id"),
          stageId: sql<null>`NULL`.as("stage_id"),
          round: sql<number>`0`.as("round"),
          rateBp: sql<null>`NULL`.as("rate_bp"),
          baseAmount: sql<null>`NULL`.as("base_amount"),
          invoiceId: feeInvoices.invoiceId,
          note: sql<string>`${"Оплата рахунку"}`.as("note"),
          createdBy: sql<string>`${"system"}`.as("created_by"),
          createdAt: sql<number>`${now}`.as("created_at"),
        })
        .from(feeInvoices)
        .where(canApply),
    )
    .onConflictDoNothing()
    .returning({ id: feeEntries.id });
  const [inserted] = await db.batch([entry, update]);
  return inserted.length > 0 ? { credited: true, userId: row.userId, amountKop } : idle;
};
