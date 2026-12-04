import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import type { InvoiceCheck, Placement } from "@/lib/placement/types";
import { CurrentPlacement } from "./current-placement";
import { PlacementShell } from "./placement-shell";
import { useClosePlacementInvoice } from "./use-close-placement-invoice";

const PRICE = new Intl.NumberFormat("uk-UA");

export namespace PendingPlacementTypes {
  export type Props = {
    amount?: number;
    recheck?: () => void;
    action?: ReactNode;
    placement: Placement | null;
    published?: boolean;
    openInvoice?: { id: string; onClosed: (result: InvoiceCheck) => void };
  };
}

export const PendingPlacement = ({ amount, recheck, action, placement, published, openInvoice }: PendingPlacementTypes.Props) => {
  const { close, closing, error } = useClosePlacementInvoice(openInvoice?.id, openInvoice?.onClosed);
  return (
    <PlacementShell
      title={openInvoice ? "Рахунок створено" : "Перевірка рахунку"}
      action={action}
      footer={(recheck || openInvoice) && (
        <div className="grid gap-2">
          {recheck && <Button variant="secondary" className="w-full" disabled={closing} onClick={recheck}>Перевірити статус</Button>}
          {openInvoice && (
            <Button variant="quiet" className="w-full whitespace-normal" disabled={closing} onClick={() => void close()}>
              {closing ? "Перевіряємо рахунок…" : "Закрити неоплачений рахунок"}
            </Button>
          )}
        </div>
      )}
    >
      {placement && published !== undefined && <CurrentPlacement tier={published ? placement.tier : 1} total={placement.total} />}
      {openInvoice ? (
        <p role="status" className="auth-lead">
          {amount === undefined ? "Оплату рахунку ще не підтверджено." : `Оплату рахунку на ${PRICE.format(amount)} ₴ ще не підтверджено.`}
          {" "}Закрити рахунок можна, якщо банк підтвердить, що його не оплачено.
        </p>
      ) : (
        <p role="status" className="auth-lead">
          {amount === undefined ? "Статус цього рахунку ще уточнюється." : `Статус рахунку на ${PRICE.format(amount)} ₴ ще уточнюється.`}
          {" "}Зачекайте на результат, перш ніж платити повторно.
        </p>
      )}
      {error && <p role="alert" className="auth-error">{error}</p>}
    </PlacementShell>
  );
};
