import { getPlacementInvoiceStatus } from "@/lib/monobank/client";
import { logServer } from "@/lib/telemetry/log";
import { placementBankIdentityConflict } from "./placement-bank-confirmation";
import { attachPlacementInvoiceWithAudit, readPlacementInvoiceRecovery } from "./placement-invoice-recovery-repo";
import { applyInvoiceStatus, getPlacementInvoiceSnapshot, invalidPlacementBankStatus } from "./placement-invoice-repo";
import { announcePlacementPaid } from "./placement-paid";
import { logPlacementBankFailure, logPlacementStatusConflict } from "./placement-payment-log";
import { pushGlobal } from "./realtime";

export const isPlacementReserveId = (id: string) => /^pin_[a-f0-9]{8}$/i.test(id);
export const isPlacementBankInvoiceId = (id: string) => /^[\w-]{1,128}$/.test(id);

type RecoveryInput = { reference: string; bankInvoiceId?: string; adminUserId: string };

export const recoverPlacementInvoice = async ({ reference, bankInvoiceId, adminUserId }: RecoveryInput) => {
  const found = await readPlacementInvoiceRecovery(reference);
  if (!found) return { kind: "missing" } as const;
  const { invoice, audit } = found;
  const reserved = invoice.status === "creating" && invoice.invoiceId === "pending:" + reference;
  // Якщо вебхук випередив ручну прив’язку, той самий явно вказаний ID можна звірити повторно.
  if (!reserved && !audit && bankInvoiceId !== invoice.invoiceId) return { kind: "conflict" } as const;
  const candidate = reserved ? bankInvoiceId : invoice.invoiceId;
  if (!candidate || !isPlacementBankInvoiceId(candidate)) return { kind: "candidate_required" } as const;
  if (!reserved && bankInvoiceId !== undefined && bankInvoiceId !== candidate) return { kind: "conflict" } as const;
  const bank = await getPlacementInvoiceStatus(candidate).catch(() => null);
  if (!bank) {
    logPlacementBankFailure("placement_invoice_check_failed", invoice, undefined);
    return { kind: "unavailable" } as const;
  }
  const confirmed = await verifyAndAttach({ bank, candidate, invoice, reserved, adminUserId });
  if (confirmed !== "ready") return { kind: confirmed } as const;

  // Після прив'язки повтор не змінює аудит і застосовує той самий ідемпотентний облік.
  try {
    const result = await applyInvoiceStatus(bank);
    if (result?.credited) await announceRecoveryPayment(result, invoice.id);
    if (result?.reversed) pushGlobal({ t: "map" });
    const refreshed = await readPlacementInvoiceRecovery(reference);
    return { kind: "recovered", status: refreshed?.invoice.status ?? "created" } as const;
  } catch {
    logPlacementBankFailure("placement_invoice_check_failed", invoice, undefined);
    return { kind: "linked_pending" } as const;
  }
};

const announceRecoveryPayment = async ({ userId, amount }: { userId: string; amount: number }, operationId: string) => {
  try {
    await announcePlacementPaid(userId, amount, "/api/admin/placements/invoices/recover");
  } catch {
    // Зарахування вже записане. Якщо аналітика не відпрацювала, карту все одно оновлюємо.
    pushGlobal({ t: "map" });
    logServer({
      level: "warn", event: "placement_paid_notification_failed", message: "Не вдалося повідомити про зарахування розміщення",
      userId, detail: { operationId },
    });
  }
};

const verifyAndAttach = async (input: {
  bank: Awaited<ReturnType<typeof getPlacementInvoiceStatus>>;
  candidate: string;
  invoice: NonNullable<Awaited<ReturnType<typeof readPlacementInvoiceRecovery>>>["invoice"];
  reserved: boolean;
  adminUserId: string;
}) => {
  const { bank, candidate, invoice, reserved, adminUserId } = input;
  const identity = placementBankIdentityConflict(bank, candidate, invoice);
  if (identity) {
    logPlacementStatusConflict(invoice, identity);
    return "unconfirmed";
  }
  // Поки банк відповідав, вебхук міг прив'язати той самий рахунок.
  const snapshot = await getPlacementInvoiceSnapshot(invoice)
    ?? await getPlacementInvoiceSnapshot({ ...invoice, invoiceId: candidate });
  if (!snapshot || snapshot.row.id !== invoice.id) return "conflict";
  const invalid = invalidPlacementBankStatus(bank, snapshot);
  if (invalid) {
    logPlacementStatusConflict(invoice, invalid);
    return "unconfirmed";
  }
  if (!reserved || await attachPlacementInvoiceWithAudit(invoice, bank, adminUserId)) return "ready";
  const current = await readPlacementInvoiceRecovery(invoice.id);
  if (current?.invoice.invoiceId === candidate) return "ready";
  logPlacementStatusConflict(invoice, "state");
  return "conflict";
};
