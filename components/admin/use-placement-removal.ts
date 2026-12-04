"use client";

// components/admin/use-placement-removal.ts
//
// Зняття людини з карти й зняття блоку: причина, код автентифікатора, підтвердження, запит до API й помилка.

import { useRouter } from "next/navigation";
import { useState } from "react";
import { DECISION_COMMENT_MAX, DECISION_COMMENT_MIN } from "@/lib/admin/types";

const failureText = async (response: Response, fallback: string): Promise<string> => ((await response.json().catch(() => null)) as { detail?: string } | null)?.detail ?? fallback;

export const usePlacementRemoval = (userId: string, onChanged?: () => void) => {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [totp, setTotp] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const length = reason.trim().length;
  const reasonError = length > 0 && length < DECISION_COMMENT_MIN ? `Поясніть причину: хоча б ${DECISION_COMMENT_MIN} символів.` : null;
  const ready = length >= DECISION_COMMENT_MIN && length <= DECISION_COMMENT_MAX && /^\d{6}$/.test(totp);

  const send = async (action: "remove" | "lift", body: Record<string, unknown>, fallback: string): Promise<boolean> => {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/admin/placements/${encodeURIComponent(userId)}/${action}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      if (!response.ok) {
        setError(await failureText(response, fallback));
        return false;
      }
      if (onChanged) onChanged();
      else router.refresh();
      return true;
    } catch {
      setError("Немає зв'язку з сервером. Спробуйте ще раз.");
      return false;
    } finally {
      setConfirming(false);
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!ready) return;
    if (await send("remove", { reason, totp }, "Не вдалося зняти з карти. Спробуйте ще раз.")) {
      setOpen(false);
      setReason("");
      setTotp("");
    }
  };

  const lift = () => send("lift", {}, "Не вдалося дозволити повернення. Спробуйте ще раз.");

  return { open, setOpen, reason, setReason, reasonError, totp, setTotp, confirming, setConfirming, busy, error, ready, remove, lift };
};
