// components/deals/deal-screen/parts/fee-mark-sheet.tsx
//
// Підтвердження шторкою, як «Оплату отримано»: скасувати позначку оплати або відкрити спір щодо неї з причиною.

import { Loader2 } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Field, Textarea } from "@/components/ui/input";
import { Sheet, SheetBody, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { FEE_DISPUTE_REASON_MAX, FEE_DISPUTE_REASON_MIN } from "@/lib/fees/marks";
import type { FeeSide } from "@/lib/deals/types";
import type { FeeMarkState } from "../use-fee-mark";

export namespace FeeMarkSheetTypes {
  export type Props = { mark: FeeMarkState.Value; role: FeeSide; stageId: string; busy: boolean; error: string | null };
}

const UNDO_TEXT: Record<FeeSide, string> = {
  customer: "Етап знову чекатиме оплати, а комісію за цю позначку не нарахуємо.",
  performer: "Етап знову чекатиме оплати: позначку про отримання грошей буде знято.",
};

const DISPUTE_TEXT: Record<FeeSide, string> = {
  customer: "Спір розгляне модератор. Поки він триває, комісію за етап не нараховуємо, а вже нараховану не вважаємо простроченою.",
  performer: "Спір розгляне модератор: він прочитає ваше пояснення, листування й позначки угоди.",
};

export const FeeMarkSheet = ({ mark, role, stageId, busy, error }: FeeMarkSheetTypes.Props) => {
  const undo = mark.kind === "undo";
  const id = `fee-dispute-${stageId}`;
  return (
    <Sheet open={mark.open} onOpenChange={(open) => !open && mark.close()}>
      <SheetContent aria-describedby={undefined}>
        <SheetTitle className="ui-sheet-title">{undo ? "Скасувати позначку?" : "Відкрити спір?"}</SheetTitle>
        <SheetBody>
          <div className="grid gap-3">
            <p className="text-sm text-ink">{undo ? UNDO_TEXT[role] : DISPUTE_TEXT[role]}</p>
            {!undo && (
              <Field label="Що сталося" htmlFor={id} hint={`Від ${FEE_DISPUTE_REASON_MIN} до ${FEE_DISPUTE_REASON_MAX} символів. Пояснення бачить лише модератор.`} error={mark.problem}>
                <Textarea id={id} rows={4} value={mark.text} maxLength={FEE_DISPUTE_REASON_MAX} onChange={(event) => mark.setText(event.target.value)} />
              </Field>
            )}
            {error && (
              <p role="alert" className="auth-error">
                {error}
              </p>
            )}
            <div className="flex gap-2">
              <Button variant="offer" disabled={busy} onClick={() => void mark.submit()} className="flex-1">
                {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
                {undo ? "Так, скасувати" : "Надіслати модератору"}
              </Button>
              <Button variant="quiet" onClick={mark.close}>
                Ні
              </Button>
            </div>
          </div>
        </SheetBody>
      </SheetContent>
    </Sheet>
  );
};
