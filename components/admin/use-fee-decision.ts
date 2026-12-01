"use client";

// components/admin/use-fee-decision.ts
//
// Рішення у спорі щодо комісії: вибір, коментар, код автентифікатора, підтвердження, запит до API й помилка.

import { useRouter } from "next/navigation";
import { useState } from "react";
import { DECISION_COMMENT_MAX, DECISION_COMMENT_MIN } from "@/lib/admin/types";
import type { FeeDecision } from "@/lib/deals/types";

export const useFeeDecision = (disputeId: string) => {
  const router = useRouter();
  const [decision, setDecision] = useState<FeeDecision | "">("");
  const [comment, setComment] = useState("");
  const [totp, setTotp] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const length = comment.trim().length;
  const commentError = length > 0 && length < DECISION_COMMENT_MIN ? `Поясніть рішення: хоча б ${DECISION_COMMENT_MIN} символів.` : null;
  const ready = decision !== "" && /^\d{6}$/.test(totp) && length >= DECISION_COMMENT_MIN && length <= DECISION_COMMENT_MAX;

  const submit = async () => {
    if (!ready) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/admin/fee-disputes/${encodeURIComponent(disputeId)}/decision`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ decision, comment, totp }),
      });
      if (!response.ok) {
        const problem = (await response.json().catch(() => null)) as { detail?: string } | null;
        setError(problem?.detail ?? "Не вдалося застосувати рішення. Спробуйте ще раз.");
        return;
      }
      router.refresh();
    } catch {
      setError("Немає зв'язку з сервером. Спробуйте ще раз.");
    } finally {
      setConfirming(false);
      setBusy(false);
    }
  };

  return { decision, setDecision, comment, setComment, commentError, totp, setTotp, confirming, setConfirming, busy, error, ready, submit };
};
