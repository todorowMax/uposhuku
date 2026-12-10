import { MonobankError } from "@/lib/monobank/client";
import { logServer } from "@/lib/telemetry/log";

export const logPlacementBankFailure = (event: "placement_invoice_failed" | "placement_invoice_check_failed", operation: { id: string; userId: string }, error: unknown) => {
  const bank = error instanceof MonobankError ? error : null;
  const code = bank?.code && /^(?:[0-9]{1,6}|[a-z][0-9a-z_-]{0,23})$/i.test(bank.code) ? bank.code : null;
  logServer({
    level: event === "placement_invoice_failed" ? "error" : "warn",
    event,
    message: event === "placement_invoice_failed" ? "Не вдалося створити рахунок розміщення" : "Не вдалося перевірити рахунок розміщення",
    userId: operation.userId,
    // Текст відмови банку (errText) без нашого токена: без нього 400 від Monobank не розібрати.
    detail: { operationId: operation.id, status: bank?.status ?? null, code, bankText: bank ? bank.message.slice(0, 300) : null },
  });
};

export const logPlacementStatusConflict = (operation: { id: string; userId: string }, cause: "identity" | "timestamp" | "amount" | "partial" | "unconfirmed_reversal" | "state" | "manual_refund") => {
  logServer({
    level: "warn",
    event: "placement_invoice_status_conflict",
    message: "Дані рахунку розміщення потребують звірки",
    userId: operation.userId,
    detail: { operationId: operation.id, cause },
  });
};
