// lib/fees/fees.types.ts
//
// Типи комісії за фактом, спільні для чистої логіки, сервера й клієнта. Суми в копійках.

export namespace FeeTypes {
  export type EntryKind = "accrual" | "payment" | "adjustment";

  /** Нарахування за один етап: що саме треба записати в журнал. */
  export interface Accrual {
    dealId: string;
    stageId: string;
    /** Котре нарахування етапу: росте, коли модератор скасував попереднє. */
    round: number;
    /** База: сума етапу в копійках. */
    baseKop: number;
    rateBp: number;
    /** Скільки нараховуємо, копійки. */
    amountKop: number;
  }

  /** Запис журналу для балансу: потрібна лише сума. */
  export interface Amounted {
    amountKop: number;
  }

  /** Квартал за київським часом. */
  export interface Quarter {
    year: number;
    /** 1..4 */
    quarter: 1 | 2 | 3 | 4;
  }

  /** Рядок рахунку для екрана: запис із короткими даними угоди. */
  export interface EntryView {
    id: string;
    kind: EntryKind;
    amountKop: number;
    /** ISO. */
    createdAt: string;
    dealId: string | null;
    /** «#0BC3», як у картці угоди. */
    dealNumber: string | null;
    stageTitle: string | null;
    baseKop: number | null;
    rateBp: number | null;
    note: string | null;
    /** Нарахування під відкритим спором: «на розгляді», простроченим не вважається. */
    disputed?: boolean;
  }

  export interface Account {
    balanceKop: number;
    /** ISO: до якого моменту сплатити найстаріший неоплачений борг; null, коли боргу немає. */
    dueAt: string | null;
    entries: EntryView[];
  }

  /** Відповідь GET /api/fees: рахунок із прапорцем, чи комісія взагалі ввімкнена для людини. `dueAt` null, коли нічого немає. */
  export interface Overview {
    enabled: boolean;
    balanceKop: number;
    dueAt: string | null;
    entries: EntryView[];
    pendingInvoice: PendingInvoice | null;
    /** Є, коли через прострочення зараз обмежено нові запити, угоди й розмови. */
    restriction?: { overdueKop: number } | null;
  }

  /** Рахунок комісії, який банк ще обробляє: поки він є, платити вдруге не даємо. */
  export interface PendingInvoice {
    id: string;
    amountKop: number;
  }

  /** Відповідь POST /api/fees/invoice: сторінка оплати банку. */
  export interface InvoiceStart {
    id: string;
    pageUrl: string;
  }

  /** Відповідь GET /api/fees/invoices/[id]: статус рахунку в банку й баланс після нього. */
  export interface InvoiceCheck {
    status: string;
    balanceKop: number;
  }

  /** Чи нараховується комісія людині: поки /api/fees не відповів чи впав, це ще невідомо. */
  export type Status = Check | "on" | "off";
  export type Check = "loading" | "error";

  /** Що казати людині про рахунок: оплачено, не вийшло чи банк ще обробляє. */
  export type InvoiceOutcome = "paid" | "failed" | "pending";
}
