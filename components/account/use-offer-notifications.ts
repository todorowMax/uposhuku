"use client";

import { useEffect } from "react";
import type { createOfferNotifications } from "@/lib/offer-notifications";
import { onRealtime } from "@/lib/realtime/client";

export const useOfferNotifications = (userId: string | undefined) => {
  useEffect(() => {
    if (!userId) return;
    let active = true;
    let queue: Promise<ReturnType<typeof createOfferNotifications>> | undefined;
    const unsubscribe = onRealtime((event) => {
      if (event.t !== "offer" || typeof event.responseId !== "string" || !event.responseId) return;
      const { responseId } = event;
      queue ??= import("@/lib/offer-notifications").then((module) => module.createOfferNotifications(userId));
      void queue.then((notices) => {
        if (active) notices.enqueue(responseId);
      }).catch(() => { queue = undefined; });
    });
    return () => {
      active = false;
      unsubscribe();
      void queue?.then((notices) => notices.dispose()).catch(() => {});
    };
  }, [userId]);
};
