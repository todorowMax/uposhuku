// lib/legal/config.ts
//
// Єдине місце з реквізитами й цифрами, які повторюються в оферті, умовах і
// політиці. Банк (Monobank) перед еквайрингом звіряє ім'я й код з договором
// ФОП, тож тут вони мають збігатися з документами, а в тексті сторінок їх
// не дублюємо: підставляємо через {плейсхолдери}.

import { RETENTION_YEARS } from "@/lib/account/deletion";
import { BANK_RESERVE_RATE, COMMISSION_RATE } from "@/lib/deals/price";
import { CRITERIA_MAX, DELIVERY_TEXT_MAX } from "@/lib/deals/dispute-aids";
import { RELEASE_CODE_FROM } from "@/lib/deals/limits";
import { HOLD_WARN_MS } from "@/lib/deals/sweep-plan";
import { HOLD_DAYS, MAX_DEAL, MAX_STAGE_AMOUNT, MAX_STAGES, MIN_DEAL, REVIEW_DAYS } from "@/lib/deals/types";
import { MIN_FEE_PAYMENT_KOP, POSTPAID_FEE_BP } from "@/lib/fees/fees";
import { FEE_DISPUTE_DAYS, FEE_UNDO_MINUTES } from "@/lib/fees/marks";
import { DUE_GRACE_DAYS } from "@/lib/fees/period";
import { MAX_PAYMENT, MIN_PAYMENT, MIN_TOP_UP } from "@/lib/placement/pricing";

export const SERVICE_NAME = "Findlyfy";

/** Той самий ФОП, що й в Укошику. Якщо проєкт піде на іншу особу, міняємо лише тут. */
export const OPERATOR = {
  entity: "ФОП Тодоров Максим Олександрович",
  fullName: "Тодоров Максим Олександрович",
  taxId: "3593211091",
  address: "Україна, Київська обл., Броварський р-н, с. Погреби, вул. Молодіжна, буд. 6А",
  /** Гривневий IBAN розрахункового рахунку ФОП у monobank, на який банк зараховує оплати. */
  iban: "UA473220010000026007320087756",
} as const;

/**
 * Пошта для звернень. Cloudflare Email Routing пересилає її на пошту власника,
 * відправка йде через Resend. Якщо адреса зміниться, міняємо тут (і більше ніде).
 */
export const CONTACT_EMAIL = "hello@findlyfy.com";

/** Відкрита група спільноти в Telegram: тут пишуть питання й пропозиції. */
export const TELEGRAM_GROUP_URL = "https://t.me/findlyfy";

/** Телефон Оператора для реквізитів оферти безпечної угоди (вимога банку до договору). */
export const CONTACT_PHONE = "+34 656 940 473";

/** Скільки робочих днів сторони домовляються самі, перш ніж відкрити спір. */
export const DISPUTE_TALK_DAYS = 2;

/** Строк на спір щодо комісії за фактом: той самий, що перевіряє сервер (lib/fees/marks.ts). */
export { FEE_DISPUTE_DAYS };

/**
 * Редакція політики конфіденційності, з якої виконавець у чаті бачить профіль замовника-виконавця. Хто її (чи новішу) не
 * прийняв, тому зв'язок ролей не показуємо. Наступні версії політики цю дату не міняють. Виняток: якщо на прод раніше
 * вийде редакція з такою чи пізнішою датою без абзацу про профіль, сталу піднімають до першої редакції з ним.
 */
export const CUSTOMER_PROFILE_PRIVACY = "2026-12-01";

/** Перша редакція, за якою загальну суму за розміщення видно на карті. */
export const PLACEMENT_TOTAL_PRIVACY = "2026-12-12";

/**
 * Версії документів, дата зміни змісту (РРРР-ММ-ДД). Піднімаємо вручну, коли змінюється сенс тексту: тоді кожен
 * користувач має прийняти нову версію ще раз (lib/legal/acceptance.ts). Дрібна правка друкарської помилки версію не чіпає.
 * `UPDATED` нижче рахується від цих значень, а не навпаки, тож дата на сторінці й версія в базі не розійдуться.
 */
export const LEGAL_VERSIONS = {
  terms: "2026-12-02",
  privacy: "2026-12-12",
  offer: "2026-12-12",
  safeDealOffer: "2026-11-13",
  cryptoRisk: "2026-11-13",
} as const;

const MONTHS = ["січня", "лютого", "березня", "квітня", "травня", "червня", "липня", "серпня", "вересня", "жовтня", "листопада", "грудня"];

/** «2026-11-13» у «13 листопада 2026 року». */
export const formatLegalDate = (version: string): string => {
  const [year, month, day] = version.split("-").map(Number);
  return `${day} ${MONTHS[month - 1]} ${year} року`;
};

/** Дати останньої правки кожного документа. */
export const UPDATED = {
  offer: formatLegalDate(LEGAL_VERSIONS.offer),
  terms: formatLegalDate(LEGAL_VERSIONS.terms),
  privacy: formatLegalDate(LEGAL_VERSIONS.privacy),
  contacts: "17 жовтня 2026 року",
  safeDealOffer: formatLegalDate(LEGAL_VERSIONS.safeDealOffer),
} as const;

/** Частка винагороди Оператора в комісії: комісія мінус резерв банку (резерв рахується від суми платежу, ціна + комісія). */
const operatorShare = COMMISSION_RATE - BANK_RESERVE_RATE * (1 + COMMISSION_RATE);

const money = (value: number) => new Intl.NumberFormat("uk-UA").format(value).replace(/ /g, " ");

/** Значення для {плейсхолдерів} у текстах. */
export const LEGAL_VALUES: Record<string, string> = {
  service: SERVICE_NAME,
  entity: OPERATOR.entity,
  taxId: OPERATOR.taxId,
  address: OPERATOR.address,
  email: CONTACT_EMAIL,
  minPayment: money(MIN_PAYMENT),
  minTopUp: money(MIN_TOP_UP),
  maxPayment: money(MAX_PAYMENT),
  holdDays: String(HOLD_DAYS),
  maxStages: String(MAX_STAGES),
  fee: String(Math.round(COMMISSION_RATE * 100)),
  reserve: String(Math.round(BANK_RESERVE_RATE * 100)),
  operatorFee: String(Math.round(operatorShare * 100)),
  holdWarnDays: String(Math.round(HOLD_WARN_MS / 86_400_000)),
  releaseCodeFrom: money(RELEASE_CODE_FROM),
  criteriaMax: String(CRITERIA_MAX),
  deliveryMax: String(DELIVERY_TEXT_MAX),
  minDeal: money(MIN_DEAL),
  maxDeal: money(MAX_DEAL),
  maxStage: money(MAX_STAGE_AMOUNT),
  reviewDays: String(REVIEW_DAYS),
  disputeTalkDays: String(DISPUTE_TALK_DAYS),
  postpaidRate: String(POSTPAID_FEE_BP / 100),
  postpaidMin: money(MIN_FEE_PAYMENT_KOP / 100),
  postpaidDueDays: String(DUE_GRACE_DAYS),
  postpaidDisputeDays: String(FEE_DISPUTE_DAYS),
  postpaidUndoMin: String(FEE_UNDO_MINUTES),
  retentionYears: String(RETENTION_YEARS),
};

/** Підставляє значення в текст. Невідомий плейсхолдер лишається видно, щоб тест його впіймав. */
export const fill = (text: string): string => text.replace(/\{(\w+)\}/g, (match, key: string) => LEGAL_VALUES[key] ?? match);
