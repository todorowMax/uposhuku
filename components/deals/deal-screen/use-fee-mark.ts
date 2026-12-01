"use client";

// components/deals/deal-screen/use-fee-mark.ts
//
// Позначка оплати одного етапу на екрані угоди: зворотний відлік скасування, чи можна відкрити спір і шторка
// підтвердження. Правила ті самі, що й на сервері (lib/fees/marks.ts), а останнє слово за ним.

import { useEffect, useState } from "react";
import { checkDisputeReason, disputeError, FEE_UNDO_MS, undoDeadline } from "@/lib/fees/marks";
import type { Deal, DealStage, FeeSide } from "@/lib/deals/types";
import type { DealScreenState } from "./use-deal-screen";

export namespace FeeMarkState {
  export type Kind = "undo" | "dispute";
  export type Options = { deal: Deal; stage: DealStage; role: FeeSide; screen: DealScreenState.Value };
  export type Value = ReturnType<typeof useFeeMark>;
}

const SECOND_MS = 1000;

/** «29:05» із мілісекунд, що лишились. */
const clock = (ms: number): string => {
  const seconds = Math.max(0, Math.ceil(ms / SECOND_MS));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
};

export const useFeeMark = ({ deal, stage, role, screen }: FeeMarkState.Options) => {
  const [now, setNow] = useState(() => Date.now());
  // Вид лишається після закриття: шторка виїжджає зі своїм текстом.
  const [kind, setKind] = useState<FeeMarkState.Kind>("undo");
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const deadline = undoDeadline(deal, stage, { side: role, now });
  const disputable = disputeError(deal, stage, { side: role, now }) === null;

  useEffect(() => {
    if (deadline === null) return;
    const timer = setInterval(() => setNow(Date.now()), SECOND_MS);
    return () => clearInterval(timer);
  }, [deadline]);

  const ask = (next: FeeMarkState.Kind) => {
    screen.clearError();
    setProblem(null);
    setKind(next);
    setOpen(true);
  };

  const submit = async () => {
    const checked = kind === "dispute" ? checkDisputeReason(text) : null;
    if (checked && "error" in checked) return setProblem(checked.error);
    setProblem(null);
    if (await screen.feeMark({ action: kind, stageId: stage.id, reason: checked?.reason })) {
      setOpen(false);
      setText("");
    }
  };

  // Позначка могла з'явитися пізніше за останній відлік `now`: більше за весь строк не показуємо.
  const left = deadline === null ? null : clock(Math.min(FEE_UNDO_MS, deadline - now));

  return { left, disputable, kind, open, ask, close: () => setOpen(false), text, setText, problem, submit };
};
