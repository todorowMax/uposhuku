"use client";

// components/deals/deal-screen/parts/deal-completed.tsx
//
// Низ завершеної угоди. Замовнику: «Закрити запит», поки його запит відкритий, і форма відгуку. Виконавцю:
// отриманий відгук (без відгуку нічого). Екран угоди вантажить цей файл ліниво: розмови входять у перше завантаження.

import { useState } from "react";
import { Loader2, Star } from "@/components/icons";
import { useCloseRequest } from "@/components/requests/use-close-request";
import { Button } from "@/components/ui/button";
import { requestsStore } from "@/lib/auth/client";
import type { NextStepTypes } from "@/lib/deals/next-step";
import type { Deal } from "@/lib/deals/types";
import { useStore } from "@/lib/store";
import { useDealReview } from "../use-review-form";
import { ReviewCard } from "./review-card";
import { ReviewForm } from "./review-form";

/** У списку лише мої запити, тож знайдений запит мій. «Запит закрито» лишається, лише коли його закрили тут. */
const CloseRequestBox = ({ requestId }: { requestId: string }) => {
  const request = useStore(requestsStore)?.find((item) => item.id === requestId);
  const { state, close } = useCloseRequest();
  const [closedHere, setClosedHere] = useState(false);
  const open = request?.status === "open";
  if (!open && !closedHere) return null;
  return (
    <div className="deal-box">
      <p role="status" className="text-sm text-ink">
        {open ? "Роботу завершено, а запит ще на карті." : "Запит закрито."}
      </p>
      {open && (
        <Button variant="secondary" disabled={state?.busy} onClick={() => void close(requestId).then(setClosedHere)} className="mt-2 w-auto px-4">
          {state?.busy && <Loader2 className="size-4 animate-spin" />}
          Закрити запит
        </Button>
      )}
      {state?.error && (
        <p role="alert" className="auth-error mt-2">
          {state.error}
        </p>
      )}
    </div>
  );
};

const ReceivedReview = ({ dealId }: { dealId: string }) => {
  const [review] = useDealReview(dealId);
  return review ? <ReviewCard title="Відгук замовника" icon={<Star className="size-4" />} review={review} /> : null;
};

export const DealCompleted = ({ deal, role }: { deal: Deal; role: NextStepTypes.Role }) =>
  role === "performer" ? (
    <ReceivedReview dealId={deal.id} />
  ) : (
    <>
      {deal.requestId && <CloseRequestBox requestId={deal.requestId} />}
      <ReviewForm dealId={deal.id} performerName={deal.performer.name} />
    </>
  );
