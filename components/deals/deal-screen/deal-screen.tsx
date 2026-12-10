"use client";

// components/deals/deal-screen/deal-screen.tsx
//
// Екран угоди (шар «екран», DESIGN.md): сводка й етапи, умови, скарга, відгук. Унизу закріплена одна головна
// кнопка кроку, який за мною (lib/deals/next-step.ts). На десктопі це панель ліворуч від чату.

import dynamic from "next/dynamic";
import { Loader2 } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Screen } from "@/components/ui/screen";
import { ComplaintBox } from "@/components/deals/complaint-box";
import { loadDeals } from "@/lib/deals/client";
import { complaintStageError } from "@/lib/deals/complaints";
import { paymentReturnStore } from "@/lib/deals/use-payment-return";
import { formatKop, quoteStage } from "@/lib/deals/price";
import { PAYMENT_RETURN_TEXT, dealName } from "@/lib/deals/summary";
import { needsMe, type NextStepTypes } from "@/lib/deals/next-step";
import type { Deal } from "@/lib/deals/types";
import { useStore } from "@/lib/store";
import { CustomerStageActions } from "./parts/customer-stage-actions";
import { DealSummary } from "./parts/deal-summary";
import { PerformerStageActions } from "./parts/performer-stage-actions";
import { DeliveryScreen } from "./parts/delivery-screen";
import { EscrowScreen } from "./parts/escrow-screen";
import { FeeMarkControls } from "./parts/fee-mark-controls";
import { useExitMount } from "@/lib/ui/use-exit-mount";
import { PaymentScreen } from "./parts/payment-screen";
import { ProposalNotice } from "./parts/proposal-notice";
import { ReceivedSheet } from "./parts/received-sheet";
import { ReleaseSheet } from "./parts/release-sheet";
import { StageTimeline } from "./parts/stage-timeline";
import { useDealScreen } from "./use-deal-screen";

// Блоки завершеної угоди вантажимо окремо: екран угоди входить у перше завантаження карти.
const DealCompleted = dynamic(() => import("./parts/deal-completed").then((module) => module.DealCompleted), { ssr: false });

export namespace DealScreenTypes {
  export type Props = {
    deal: Deal;
    role: NextStepTypes.Role;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    /** Угода змінилась після дії: батько кладе її у свій список. */
    onChanged: (deal: Deal) => void;
    /** Панель вийшла з екрана (рух закінчено). */
    onClosed?: () => void;
  };
}

export const DealScreen = ({ deal, role, open, onOpenChange, onChanged, onClosed }: DealScreenTypes.Props) => {
  const screen = useDealScreen({ deal, role, onChanged });
  const paymentReturn = useStore(paymentReturnStore);
  const { stage, footerStep, busy } = screen;
  // Допоміжні екрани лишаються в розмітці, поки виходять.
  const delivery = useExitMount(screen.delivering && stage ? stage : null);
  const escrow = useExitMount(screen.escrowOpen && stage && deal.method === "escrow" ? stage : null);
  const payment = useExitMount(screen.paying && stage?.status === "pending" ? stage : null);
  // Сума до оплати на кнопці: людина бачить, скільки заморозить.
  const payLabel = footerStep?.action === "pay" && stage ? `${footerStep.label} ${formatKop(quoteStage(stage.amount).total)}` : footerStep?.label;

  return (
    <Screen
      open={open}
      onOpenChange={onOpenChange}
      onClosed={onClosed}
      title={dealName(deal)}
      desktop="panel"
      footer={
        footerStep ? (
          <Button variant="offer" disabled={busy !== null} onClick={screen.doStep} className="w-full">
            {busy !== null && <Loader2 className="size-4 animate-spin" />}
            {payLabel}
          </Button>
        ) : undefined
      }
    >
      <div className="deal">
        <DealSummary deal={deal} todo={needsMe(deal, role)} />
        {deal.status === "proposed" && <ProposalNotice deal={deal} role={role} screen={screen} />}
        {deal.status !== "proposed" && (
          <StageTimeline
            deal={deal}
            role={role}
            actions={(item) =>
              role === "performer" ? <PerformerStageActions deal={deal} stage={item} screen={screen} /> : <CustomerStageActions deal={deal} stage={item} screen={screen} />
            }
            marks={(item) => <FeeMarkControls deal={deal} stage={item} role={role} screen={screen} />}
          />
        )}
        {paymentReturn?.dealId === deal.id && (
          <p role="status" className="deal-note">
            {PAYMENT_RETURN_TEXT[paymentReturn.state]}
          </p>
        )}
        {screen.error && (
          <p role="alert" className="auth-error">
            {screen.error}
          </p>
        )}
        {deal.status === "accepted" && stage && !complaintStageError(deal, stage) && <ComplaintBox dealId={deal.id} stageId={stage.id} />}
        {deal.status === "completed" && <DealCompleted deal={deal} role={role} />}
      </div>
      {stage && <ReleaseSheet deal={deal} stage={stage} screen={screen} />}
      {role === "performer" && <ReceivedSheet screen={screen} />}
      {delivery.shown && (
        <DeliveryScreen
          open={delivery.open}
          dealId={deal.id}
          busy={screen.busy === "deliver"}
          onOpenChange={screen.setDelivering}
          onSubmit={async (fields) => {
            if (await screen.act("deliver", fields)) screen.setDelivering(false);
          }}
        />
      )}
      {escrow.shown && (
        <EscrowScreen deal={deal} stage={escrow.shown} side={role} open={escrow.open} onOpenChange={screen.setEscrowOpen} onChanged={() => void loadDeals(deal.requestId)} />
      )}
      {payment.shown && (
        <PaymentScreen
          deal={deal}
          stage={payment.shown}
          open={payment.open}
          busy={screen.busy === "claim_paid"}
          onOpenChange={screen.setPaying}
          onClaim={async (via) => {
            const done = await screen.run("claim_paid", stage, { via });
            if (done) screen.setPaying(false);
            return done;
          }}
        />
      )}
    </Screen>
  );
};
