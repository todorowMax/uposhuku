"use client";

// components/fees/postpaid-fee-row.tsx
//
// Рядок «Комісія платформи 5% · 1 100 ₴» під сумою прямого переказу, коли замовнику нараховується комісія за фактом.
// Кнопка «?» пояснює, коли вона стягується (ResponsiveHint). Рядок стоїть у `dl.deal-summary` форм умов і пропозиції
// виконавця. Форми беруть ставку з константи, готова угода передає записану в ній (`deal.fee.rateBp`).

import { Button } from "@/components/ui/button";
import { ResponsiveHint } from "@/components/ui/responsive-hint";
import { POSTPAID_FEE_BP } from "@/lib/fees/fees";
import { FEE_UNDO_MINUTES } from "@/lib/fees/marks";
import { formFeeAmount, formFeeLabel } from "@/lib/fees/view";

export namespace PostpaidFeeRowTypes {
  export type Props = { totalUah: number; rateBp?: number };
}

export const PostpaidFeeRow = ({ totalUah, rateBp = POSTPAID_FEE_BP }: PostpaidFeeRowTypes.Props) => (
  <div className="items-center">
    <dt className="flex items-center gap-1.5">
      {formFeeLabel(rateBp)}
      <ResponsiveHint
        title="Про комісію платформи"
        trigger={
          <Button variant="icon" aria-label="Про комісію платформи">
            ?
          </Button>
        }
      >
        Нараховується на ваш рахунок через {FEE_UNDO_MINUTES} хвилин після позначки оплати етапу («Я оплатив(ла)» чи «Оплату отримано») або раніше, коли оплату підтверджено. Помилкову позначку можна скасувати, а незгоду оскаржити прямо в угоді. Сплатити можна будь-коли, до кінця кварталу плюс 14 днів. Гарантії платформи в прямому переказі немає.
      </ResponsiveHint>
    </dt>
    <dd className="tabular-nums">{formFeeAmount(totalUah, rateBp)}</dd>
  </div>
);
