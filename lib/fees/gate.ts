// lib/fees/gate.ts
//
// Відмова `fee_overdue` в браузері: одна шторка «Сплатіть … щоб продовжити» на всі входи (components/fees/fee-due-sheet.tsx,
// монтує FeesHost). Сервер перевіряє борг на кожній дії сам (lib/server/fee-gate.ts); клієнт лише показує шторку. На
// відміну від телефону дію не повторюємо: оплата веде на сторінку банку. Файл без залежностей від API-клієнтів,
// бо його викликає розбір помилок (lib/auth/client.ts, lib/chat/client.ts).

import { createStore } from "@/lib/store";
import { FEE_OVERDUE_CODE } from "./codes";

/** null: шторку ще не просили (її код не вантажимо); далі `open` каже, чи вона відкрита. */
export const feeSheetStore = createStore<{ open: boolean } | null>(null);

export const askFeePayment = () => feeSheetStore.set({ open: true });

export const closeFeeSheet = () => feeSheetStore.set({ open: false });

/** Чи це відмова через борг самої людини: її пояснює шторка, тож як збій її не показуємо. */
export const isFeeRefusal = (error: unknown): boolean => error instanceof Error && "code" in error && error.code === FEE_OVERDUE_CODE;
