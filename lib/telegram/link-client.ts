"use client";

// lib/telegram/link-client.ts
//
// Підключення Telegram у браузері: «Підключити» відкриває бота з одноразовим
// посиланням, а сайт чекає підтвердження: подією реального часу (бот її
// штовхає, щойно людина натисне Start) і запасним опитуванням.

import { useStore, createStore } from "@/lib/store";
import { EVENTS, track } from "@/lib/telemetry/track";

export interface TelegramState {
  loaded: boolean;
  /** Бот налаштований на сервері. Ні: рядок лишається з поясненням «скоро». */
  available: boolean;
  linked: boolean;
  username: string | null;
  /** Людина заблокувала бота: треба підключити ще раз. */
  blocked: boolean;
  /** Просимо посилання на бота. */
  starting: boolean;
  /** Відкрили бота й чекаємо підтвердження. */
  waiting: boolean;
  /** Посилання на бота, поки чекаємо: браузер міг заблокувати нове вікно (Safari після запиту), тоді людина тисне сама. */
  url: string | null;
  error: string | null;
}

const EMPTY: TelegramState = { loaded: false, available: false, linked: false, username: null, blocked: false, starting: false, waiting: false, url: null, error: null };
export const telegramStore = createStore<TelegramState>(EMPTY);
export const useTelegram = () => useStore(telegramStore);

/** Скільки чекаємо, поки людина натисне Start у Telegram. */
export const WAIT_MS = 3 * 60 * 1000;
let waitTimer = 0;
/** Номер спроби підключення: скасована чи чужа відповідь більше нічого не відкриває. */
let attempt = 0;
/** Чий стан лежить у сховищі. */
let owner: string | null = null;

export const loadTelegram = async (): Promise<void> => {
  const asked = owner;
  try {
    const response = await fetch("/api/telegram/link", { cache: "no-store" });
    if (!response.ok) return;
    const data = (await response.json()) as Pick<TelegramState, "available" | "linked" | "username" | "blocked">;
    if (asked !== owner) return;
    const current = telegramStore.get();
    // Підключилось: чекати більше нічого.
    const waiting = current.waiting && !data.linked;
    if (current.waiting && data.linked) window.clearTimeout(waitTimer);
    telegramStore.set({ ...current, ...data, loaded: true, waiting, url: waiting ? current.url : null });
  } catch {
    // Мережа моргнула: лишається, що було.
  }
};

const stopWaiting = () => {
  attempt += 1;
  window.clearTimeout(waitTimer);
  telegramStore.set({ ...telegramStore.get(), starting: false, waiting: false, url: null });
};

/** Стан для того, хто увійшов; інший акаунт чи вихід спершу забувають чужий. */
export const loadTelegramFor = async (userId: string | null): Promise<void> => {
  if (owner !== userId) {
    if (owner !== null) {
      stopWaiting();
      telegramStore.set(EMPTY);
    }
    owner = userId;
  }
  if (userId) await loadTelegram();
};

export const startTelegramLink = async (): Promise<void> => {
  const current = telegramStore.get();
  if (current.starting || current.waiting) return;
  const mine = ++attempt;
  telegramStore.set({ ...current, starting: true, error: null });
  const fail = (error: string) => telegramStore.set({ ...telegramStore.get(), starting: false, error });
  let response: Response;
  try {
    response = await fetch("/api/telegram/link", { method: "POST" });
  } catch {
    if (mine === attempt) fail("Немає зв'язку. Спробуйте ще раз.");
    return;
  }
  const data = (await response.json().catch(() => null)) as { url?: string; detail?: string } | null;
  if (mine !== attempt) return;
  if (!response.ok || !data?.url) {
    fail(data?.detail ?? "Не вдалося підключити Telegram.");
    return;
  }
  track(EVENTS.telegramLinkStarted);
  telegramStore.set({ ...telegramStore.get(), starting: false, waiting: true, url: data.url });
  window.clearTimeout(waitTimer);
  waitTimer = window.setTimeout(stopWaiting, WAIT_MS);
  // На телефоні відкриється застосунок Telegram.
  window.open(data.url, "_blank", "noopener");
};

export const cancelTelegramLink = stopWaiting;

export const disconnectTelegram = async (): Promise<void> => {
  telegramStore.set({ ...telegramStore.get(), linked: false, username: null, blocked: false, waiting: false, url: null });
  await fetch("/api/telegram/link", { method: "DELETE" }).catch(() => {});
};
