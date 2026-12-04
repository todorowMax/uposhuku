import type { InvoiceStatusResponse } from "@/lib/monobank/client";
import type { PlacementInvoice } from "./placement-invoice-repo";

export const placementBankIdentityConflict = (
  bank: InvoiceStatusResponse,
  bankInvoiceId: string,
  operation: Pick<PlacementInvoice, "id" | "amount">,
): "identity" | "amount" | null => {
  if (bank.invoiceId !== bankInvoiceId || bank.reference !== operation.id) return "identity";
  if (bank.amount !== operation.amount * 100 || bank.ccy !== 980) return "amount";
  return null;
};
