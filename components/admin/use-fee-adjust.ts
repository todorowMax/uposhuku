"use client";

// components/admin/use-fee-adjust.ts
//
// Коригування комісії: напрям, сума в гривнях, причина, код автентифікатора, підтвердження, запит до API й помилка.

import { useRouter } from "next/navigation";
import { useState } from "react";
import { DECISION_COMMENT_MAX, DECISION_COMMENT_MIN } from "@/lib/admin/types";
import { parseAdjustmentKop } from "@/lib/fees/adjustment";

export namespace FeeAdjustTypes {
  export type Direction = "add" | "reduce";
}

export const useFeeAdjust = (userId: string) => {
  const router = useRouter();
  const [direction, setDirection] = useState<FeeAdjustTypes.Direction | "">("");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [totp, setTotp] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const kop = parseAdjustmentKop(amount);
  const length = reason.trim().length;
  const reasonError = length > 0 && length < DECISION_COMMENT_MIN ? `Поясніть причину: хоча б ${DECISION_COMMENT_MIN} символів.` : null;
  const amountError = amount && kop === null ? "Сума в гривнях, до двох знаків після коми, не більше 100 000." : null;
  const ready = direction !== "" && kop !== null && /^\d{6}$/.test(totp) && length >= DECISION_COMMENT_MIN && length <= DECISION_COMMENT_MAX;
  const signedKop = kop === null ? 0 : direction === "reduce" ? -kop : kop;

  const submit = async () => {
    if (!ready) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/admin/fee-debtors/${encodeURIComponent(userId)}/adjust`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ amountKop: signedKop, reason, totp }),
      });
      if (!response.ok) {
        const problem = (await response.json().catch(() => null)) as { detail?: string } | null;
        setError(problem?.detail ?? "Не вдалося записати коригування. Спробуйте ще раз.");
        return;
      }
      setDirection("");
      setAmount("");
      setReason("");
      setTotp("");
      router.refresh();
    } catch {
      setError("Немає зв'язку з сервером. Спробуйте ще раз.");
    } finally {
      setConfirming(false);
      setBusy(false);
    }
  };

  return { direction, setDirection, amount, setAmount, amountError, signedKop, reason, setReason, reasonError, totp, setTotp, confirming, setConfirming, busy, error, ready, submit };
};
