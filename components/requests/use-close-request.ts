"use client";

import { useState } from "react";
import { ApiError, closeActiveRequest } from "@/lib/auth/client";
import { mapRequestsStore, mapSelectedRequest } from "@/lib/feed/map-requests";

/**
 * «Закрити запит» поза доком (картка на карті, завершена угода): та сама дія, що в доку (`closeActiveRequest`,
 * тож «Відновити» лишається в «Моїх запитах»), а пін одразу сходить і з карти запитів, не чекаючи опитування.
 * Стан несе id запиту: одна картка на карті показує по черзі різні запити.
 */
export const useCloseRequest = () => {
  const [state, setState] = useState<{ id: string; busy: boolean; error: string | null } | null>(null);

  const close = async (id: string) => {
    setState({ id, busy: true, error: null });
    try {
      await closeActiveRequest(id);
    } catch (reason) {
      setState({ id, busy: false, error: reason instanceof ApiError ? reason.message : "Не вдалося закрити запит." });
      return false;
    }
    const current = mapRequestsStore.get();
    mapRequestsStore.set({ ...current, items: current.items.filter((item) => item.id !== id) });
    if (mapSelectedRequest.get() === id) mapSelectedRequest.set(null);
    setState(null);
    return true;
  };

  return { state, close };
};
