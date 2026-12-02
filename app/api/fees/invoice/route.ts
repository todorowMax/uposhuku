// POST /api/fees/invoice {amountKop?} — рахунок Monobank на оплату комісії за фактом. Без суми беремо весь борг;
// з сумою: від 100 ₴ і не більше за борг. Платіжний рахунок у людини один: попередні незавершені спершу розбираємо
// з банком (lib/server/fee-invoice-open.ts). Поки банк обробляє попередній, новий не створюємо (409
// `fee_invoice_pending`), попередній виявився оплаченим: теж без нового (409 `fee_already_paid`), банк не відповів
// (зокрема за `FEE_BANK_TIMEOUT_MS`): 502. Оплату в журнал пише лише вебхук з підписом (/api/monobank/webhook)
// або звірка після success.

import { problem, readJson } from "@/lib/api/problem";
import { FEE_ALREADY_PAID_CODE } from "@/lib/fees/codes";
import { MIN_FEE_PAYMENT_KOP } from "@/lib/fees/fees";
import { createInvoice, FEE_BANK_TIMEOUT_MS, MonobankError } from "@/lib/monobank/client";
import { getSessionUser } from "@/lib/server/auth";
import { readVar, siteUrl } from "@/lib/server/env";
import { clearFeeBankFailure, noteFeeBankFailure } from "@/lib/server/fee-bank-down";
import { closeFeeInvoices, withFeeInvoiceLock } from "@/lib/server/fee-invoice-open";
import { createFeeInvoice, feeAccount, listUnfinishedFeeInvoices, newFeeInvoiceId } from "@/lib/server/fee-repo";
import { legalGate } from "@/lib/server/legal-gate";
import { rateLimited } from "@/lib/server/rate-limit";
import { logServer } from "@/lib/telemetry/log";

const kopText = (kop: number) => `${(kop / 100).toLocaleString("uk-UA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₴`;

/** Сума до оплати або текст відмови. */
const pickAmount = (requested: unknown, debtKop: number): number | string => {
  if (debtKop <= 0) return "Боргу немає: платити нічого.";
  if (requested === undefined || requested === null) return debtKop;
  if (typeof requested !== "number" || !Number.isInteger(requested)) return "Сума має бути цілим числом копійок.";
  if (requested > debtKop) return `Сума більша за борг: до сплати ${kopText(debtKop)}.`;
  if (requested < MIN_FEE_PAYMENT_KOP && requested !== debtKop) return `Мінімальна оплата ${kopText(MIN_FEE_PAYMENT_KOP)}, або весь борг ${kopText(debtKop)}.`;
  return requested;
};

const noToken = () => problem(503, "Оплата тимчасово недоступна", "Оплата тимчасово недоступна. Спробуйте трохи згодом.");
/** Збій банку запам'ятовуємо: поки заплатити не виходить, боржника не обмежуємо. */
const bankSilent = async (userId: string) => {
  await noteFeeBankFailure(userId);
  return problem(502, "Банк не відповів", "Банк не відповів. Гроші не списано, спробуйте ще раз за хвилину.");
};
const conflict = (title: string, detail: string, code: string) => problem(409, title, detail, "about:blank", code);

/** Розбирає попередні незавершені рахунки: відповідь, коли новий створювати не можна, інакше null. */
const refusedByPrevious = async (userId: string): Promise<Response | null> => {
  const unfinished = await listUnfinishedFeeInvoices(userId);
  if (unfinished.length === 0) return null;
  if (!readVar("MONOBANK_TOKEN")) return noToken();
  const outcome = await closeFeeInvoices(unfinished);
  if (outcome === "pending") return conflict("Оплата в обробці", "Банк ще не підтвердив попередню оплату. Перевірте її статус, перш ніж платити повторно.", "fee_invoice_pending");
  if (outcome === "paid") return conflict("Оплату зараховано", "Попередню оплату зараховано. Новий рахунок не створено.", FEE_ALREADY_PAID_CODE);
  return outcome === "unavailable" ? bankSilent(userId) : null;
};

/** Новий рахунок; викликається під замком, тож паралельний запит сюди не зайде. */
const openInvoice = async (request: Request, userId: string): Promise<Response> => {
  const refused = await refusedByPrevious(userId);
  if (refused) return refused;
  // Борг читаємо після звірки: попередній рахунок міг щойно виявитися оплаченим.
  const body = await readJson(request);
  const amountKop = pickAmount(body?.amountKop, (await feeAccount(userId)).balanceKop);
  if (typeof amountKop === "string") return problem(400, "Сума не підходить", amountKop);
  if (!readVar("MONOBANK_TOKEN")) return noToken();

  // Адреси повернення й вебхука з SITE_URL, щоб їх не задавав заголовок запиту; без нього (локально) з запиту.
  const origin = readVar("SITE_URL")?.trim().replace(/\/$/, "") || new URL(request.url).origin;
  const id = newFeeInvoiceId();
  let invoice: { invoiceId: string; pageUrl: string };
  try {
    invoice = await createInvoice({
      amount: amountKop,
      hold: false,
      timeoutMs: FEE_BANK_TIMEOUT_MS,
      reference: id,
      destination: "Комісія платформи Findlyfy",
      webHookUrl: `${origin}/api/monobank/webhook`,
      redirectUrl: `${origin}/?fees=paid&invoice=${id}`,
      basketOrder: [{
        name: "Комісія платформи Findlyfy", qty: 1, sum: amountKop, code: "platform_fee",
        icon: `${siteUrl()}/monobank/platform-fee.png`,
      }],
    });
  } catch (error) {
    // Текст банку лише в журнал: людині він нічого не скаже.
    const bank = error instanceof MonobankError ? { status: error.status, code: error.code } : {};
    logServer({ level: "error", event: "fee_invoice_failed", message: error instanceof Error ? error.message : "unknown", detail: bank, request });
    return bankSilent(userId);
  }
  await clearFeeBankFailure(userId);
  await createFeeInvoice({ id, userId, amountKop, invoiceId: invoice.invoiceId });
  return Response.json({ id, pageUrl: invoice.pageUrl }, { status: 201 });
};

export const POST = async (request: Request) => {
  const user = await getSessionUser();
  if (!user) return problem(401, "Потрібен вхід");
  const limited = await rateLimited("feeInvoice", user.id);
  if (limited) return limited;
  const legal = await legalGate(user.id);
  if (legal) return legal;
  const result = await withFeeInvoiceLock(user.id, () => openInvoice(request, user.id));
  return result.busy ? conflict("Рахунок уже створюється", "Рахунок уже створюється в іншій вкладці. Зачекайте кілька секунд і спробуйте ще раз.", "fee_invoice_busy") : result.value;
};
