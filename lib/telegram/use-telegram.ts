"use client";

// lib/telegram/use-telegram.ts
//
// Спільні хуки стану Telegram: перше читання після входу, опитування під час очікування й ознака «ще не підключено»,
// за якою стоїть червона точка.

import { useEffect } from "react";
import { onRealtimeEvent, startPolling } from "@/lib/realtime/client";
import { loadTelegram, loadTelegramFor, useTelegram } from "@/lib/telegram/link-client";

/** Монтується один раз: читає стан після входу й далі слухає подію від бота, без опитування. */
export const useTelegramStatus = (userId: string | null) => {
  useEffect(() => {
    void loadTelegramFor(userId);
    if (userId) return onRealtimeEvent(["telegram"], () => void loadTelegram());
  }, [userId]);
};

/** Поки Telegram не підключено, слухаємо бота й запасом опитуємо; без `idleMs` лише під час очікування. */
export const useTelegramPolling = (idleMs?: number) => {
  const { linked, waiting } = useTelegram();
  useEffect(() => {
    const ms = waiting ? 4000 : idleMs;
    if (linked || !ms) return;
    return startPolling(() => void loadTelegram(), ms, ["telegram"]);
  }, [linked, waiting, idleMs]);
};

/** Бот налаштований, стан відомий, а Telegram не підключено. Гостеві стан не читають, тож для нього завжди ні. */
export const useTelegramMissing = (): boolean => {
  const { loaded, available, linked } = useTelegram();
  return loaded && available && !linked;
};

/** Пояснення точки для пунктів меню; undefined: точки немає. */
export const useTelegramDot = (): string | undefined => (useTelegramMissing() ? "Telegram не підключено" : undefined);
