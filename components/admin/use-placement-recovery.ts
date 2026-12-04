"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { reconcilePlacementReserve } from "@/lib/admin/placement-client";

export const usePlacementRecovery = (id: string, linked: boolean) => {
  const router = useRouter();
  const running = useRef(false);
  const [bankInvoiceId, setBankInvoiceId] = useState("");
  const [totp, setTotp] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState("");
  const ready = /^\d{6}$/.test(totp) && (linked || /^[\w-]{1,128}$/.test(bankInvoiceId.trim())) && !busy;

  const reconcile = async () => {
    if (!ready || running.current) return;
    running.current = true;
    setBusy(true);
    setError("");
    setResult("");
    try {
      const response = await reconcilePlacementReserve(id, { ...(linked ? {} : { bankInvoiceId: bankInvoiceId.trim() }), totp });
      setBankInvoiceId("");
      setResult(response.status === "check_pending" ? "Рахунок прив’язано. Звірку ще не завершено." : "Рахунок звірено з Monobank.");
      router.refresh();
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : "Не вдалося звірити рахунок.");
    } finally {
      running.current = false;
      setTotp("");
      setBusy(false);
    }
  };

  return { bankInvoiceId, setBankInvoiceId, totp, setTotp, busy, error, result, ready, reconcile };
};
