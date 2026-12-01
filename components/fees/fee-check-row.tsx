"use client";

// components/fees/fee-check-row.tsx
//
// Рядок комісії у формах умов, поки /api/fees не відповів: стан перевірки або «Спробувати ще». Пряму угоду замовник
// не надсилає, доки не побачить, чи є комісія. Стоїть у `dl.deal-summary`, як і postpaid-fee-row.tsx.

import { Loader2 } from "@/components/icons";
import { Button } from "@/components/ui/button";
import type { FeeTypes } from "@/lib/fees/fees.types";

export namespace FeeCheckRowTypes {
  export type Props = { state: FeeTypes.Check; onRetry: () => void };
}

export const FeeCheckRow = ({ state, onRetry }: FeeCheckRowTypes.Props) => (
  <div className="items-center">
    <dt>Комісія платформи</dt>
    <dd role="status" className="flex flex-wrap items-center justify-end gap-1.5">
      {state === "loading" ? (
        <>
          <Loader2 className="size-3.5 animate-spin" aria-hidden />
          Перевіряємо
        </>
      ) : (
        <>
          Не вдалося перевірити
          <Button variant="link" onClick={onRetry}>
            Спробувати ще
          </Button>
        </>
      )}
    </dd>
  </div>
);
