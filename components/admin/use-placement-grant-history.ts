"use client";

import { useState } from "react";
import { loadPlacementGrantHistory } from "@/lib/admin/placement-client";

type History = Awaited<ReturnType<typeof loadPlacementGrantHistory>>;

export const usePlacementGrantHistory = (userId: string) => {
  const [history, setHistory] = useState<History | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const load = async (before: number | null) => {
    setBusy(true);
    setError(false);
    try {
      const page = await loadPlacementGrantHistory(userId, before);
      setHistory({ rows: [...(history?.rows ?? []), ...page.rows], next: page.next });
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };

  return { history, busy, error, load };
};
