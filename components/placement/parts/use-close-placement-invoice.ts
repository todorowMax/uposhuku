"use client";

import { useRef, useState } from "react";
import { ApiError, sessionStore } from "@/lib/auth/client";
import { closeUnpaidPlacementInvoice, placementStore } from "@/lib/placement/client";
import type { InvoiceCheck } from "@/lib/placement/types";

export const useClosePlacementInvoice = (id: string | undefined, complete?: (result: InvoiceCheck) => void) => {
  const locked = useRef(false);
  const [closing, setClosing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const close = async () => {
    const session = sessionStore.get();
    if (!id || locked.current || session.status !== "user") return;
    locked.current = true;
    setClosing(true);
    setError(null);
    try {
      const result = await closeUnpaidPlacementInvoice(id);
      const current = sessionStore.get();
      if (current.status !== "user" || current.user.id !== session.user.id) return;
      placementStore.set(result.placement);
      complete?.(result);
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : "Не вдалося перевірити рахунок. Спробуйте ще раз.");
    } finally {
      locked.current = false;
      setClosing(false);
    }
  };

  return { close, closing, error };
};
