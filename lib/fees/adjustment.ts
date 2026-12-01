// lib/fees/adjustment.ts
//
// Ручне коригування комісії модератором: суми в копійках зі знаком. Спільне для форми й сервера.

/** Найбільше коригування одним записом: захист від зайвих нулів. */
export const FEE_ADJUSTMENT_MAX_KOP = 100_000_00;

/** «150», «150,5», «150.50» у копійки; null, коли це не додатна сума в межах `FEE_ADJUSTMENT_MAX_KOP`. */
export const parseAdjustmentKop = (raw: string): number | null => {
  const match = /^(\d{1,6})(?:[.,](\d{1,2}))?$/.exec(raw.replace(/\s/g, ""));
  if (!match) return null;
  const kop = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return kop > 0 && kop <= FEE_ADJUSTMENT_MAX_KOP ? kop : null;
};

export const isAdjustmentKop = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value !== 0 && Math.abs(value) <= FEE_ADJUSTMENT_MAX_KOP;
