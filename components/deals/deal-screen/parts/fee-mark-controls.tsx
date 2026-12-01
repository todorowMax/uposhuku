// components/deals/deal-screen/parts/fee-mark-controls.tsx
//
// Під етапом прямої угоди з комісією: «Скасувати позначку» із відліком для того, хто щойно позначив оплату, кнопка
// спору («Я не платив(ла)» у замовника, «Грошей не отримано» у виконавця) і стан спору для обох сторін. В угодах без
// комісії нічого не показує.

import { ShieldCheck } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { hasPostpaidFee } from "@/lib/fees/marks";
import type { FeeSide, StageFeeDispute } from "@/lib/deals/types";
import { useFeeMark, type FeeMarkState } from "../use-fee-mark";
import { FeeMarkSheet } from "./fee-mark-sheet";

const DISPUTE_LABEL: Record<FeeSide, string> = { customer: "Я не платив(ла)", performer: "Грошей не отримано" };

const disputeNote = (dispute: StageFeeDispute, role: FeeSide): string => {
  if (dispute.status === "paid") return "Модератор розглянув спір: платіж був.";
  if (dispute.status === "not_paid") return "Модератор розглянув спір: платежу не було. Етап знову чекає оплати.";
  const who = dispute.by === role ? "Ви відкрили спір щодо цієї оплати." : "Друга сторона відкрила спір щодо цієї оплати.";
  const fee = role === "customer" ? " Комісія за етап на розгляді." : "";
  return `${who} Його розгляне модератор.${fee}`;
};

const Controls = (props: FeeMarkState.Options) => {
  const { stage, role, screen } = props;
  const mark = useFeeMark(props);
  const timerId = `fee-undo-${stage.id}`;
  return (
    <>
      {stage.feeDispute && (
        <p role="status" className="deal-note mt-2">
          <ShieldCheck className="size-3.5" aria-hidden />
          {disputeNote(stage.feeDispute, role)}
        </p>
      )}
      {mark.left !== null && (
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
          <Button variant="quiet" aria-describedby={timerId} onClick={() => mark.ask("undo")} className="w-auto px-4">
            Скасувати позначку
          </Button>
          {/* role="timer" не оголошує зміни: читач чує залишок, коли доходить до кнопки. */}
          <span id={timerId} role="timer" className="pe-hint tabular-nums">
            Можна ще {mark.left}
          </span>
        </div>
      )}
      {mark.disputable && (
        <Button variant="link" onClick={() => mark.ask("dispute")} className="mt-2 w-fit text-sm">
          {DISPUTE_LABEL[role]}
        </Button>
      )}
      <FeeMarkSheet mark={mark} role={role} stageId={stage.id} busy={screen.busy === "fee_mark"} error={screen.error} />
    </>
  );
};

export const FeeMarkControls = (props: FeeMarkState.Options) => (hasPostpaidFee(props.deal) ? <Controls {...props} /> : null);
