"use client";

import { sessionStore } from "@/lib/auth/client";
import { notifyUser, prefsStore } from "@/lib/notifications";
import { offerSoundEnabled, playOfferSound } from "@/lib/offer-sound";
import { isQuietHour } from "@/lib/quiet-hours";

const COOLDOWN_MS = 30_000;
const BATCH_MS = 650;
const BACKGROUND_DELAY_MS = 350;
const RECENT_LIMIT = 256;

interface Delivery {
  at: number;
  ids: string[];
}

const readDelivery = (key: string, fallback: Delivery | null): Delivery | null => {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(key) ?? "null");
    if (parsed && typeof parsed === "object" && "at" in parsed && typeof parsed.at === "number" && Number.isFinite(parsed.at) &&
      "ids" in parsed && Array.isArray(parsed.ids) && parsed.ids.every((id: unknown) => typeof id === "string")) {
      return { at: parsed.at, ids: parsed.ids };
    }
  } catch {
    // Якщо сховище недоступне, лишається обмеження для цієї вкладки.
  }
  return fallback;
};

const deliver = (userId: string, count: number, now: number) => {
  const { quietHours } = prefsStore.get();
  const title = count === 1 ? "Новий відгук" : "Нові відгуки";
  const body = count === 1 ? "Виконавець відгукнувся на ваш запит." : `Нових відгуків: ${count}. Перегляньте їх у Findlyfy.`;
  notifyUser(title, body, { tag: "findlyfy-offers", silent: true });
  if (offerSoundEnabled(userId) && !(quietHours && isQuietHour(now))) playOfferSound();
};

/** Одна черга у вкладці, спільна з іншими точка відліку після показу. */
export const createOfferNotifications = (userId: string) => {
  const key = `vm:offer-notices:${userId}`;
  const pending = new Set<string>();
  let lastDelivery: Delivery | null = null;
  let timer = 0;
  let disposed = false;

  const flush = () => {
    const session = sessionStore.get();
    if (disposed || session.status !== "user" || session.user.id !== userId || !prefsStore.get().kinds.offers) {
      pending.clear();
      return;
    }
    const previous = readDelivery(key, lastDelivery);
    for (const id of previous?.ids ?? []) pending.delete(id);
    if (!pending.size) return;

    const now = Date.now();
    const wait = previous ? Math.min(COOLDOWN_MS, previous.at + COOLDOWN_MS - now) : 0;
    if (wait > 0) {
      schedule(wait);
      return;
    }

    lastDelivery = { at: now, ids: [...(previous?.ids ?? []), ...pending].slice(-RECENT_LIMIT) };
    try {
      localStorage.setItem(key, JSON.stringify(lastDelivery));
    } catch {
      // lastDelivery тримає обмеження до закриття вкладки.
    }
    const count = pending.size;
    pending.clear();
    deliver(userId, count, now);
  };

  const schedule = (delay: number) => {
    // Дати відкритій на екрані вкладці першою обробити подію.
    const tabDelay = document.hidden ? BACKGROUND_DELAY_MS : 0;
    timer = window.setTimeout(() => {
      const run = () => {
        timer = 0;
        flush();
      };
      const locks = navigator.locks;
      if (locks) void locks.request(key, run).catch(() => { if (timer) run(); });
      else run();
    }, delay + tabDelay);
  };

  return {
    enqueue: (id: string) => {
      if (disposed || !prefsStore.get().kinds.offers) return;
      pending.add(id);
      if (!timer) schedule(BATCH_MS);
    },
    dispose: () => {
      disposed = true;
      pending.clear();
      window.clearTimeout(timer);
    },
  };
};
