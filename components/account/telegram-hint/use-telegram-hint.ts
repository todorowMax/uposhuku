"use client";

// Коли підказку про Telegram видно й коли вона зникає назавжди.

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { onConsentChange, shouldAskConsent } from "@/kit/telemetry/client";
import { readHint, writeHint } from "@/lib/telegram/hint";
import { useTelegram } from "@/lib/telegram/link-client";
import { useTelegramPolling } from "@/lib/telegram/use-telegram";

/** Скільки «Підключено» стоїть на екрані, перш ніж підказка закриється сама. */
export const SUCCESS_MS = 2400;

const subscribeConsent = (notify: () => void) => onConsentChange(() => notify());
const waitOnServer = () => true;

export const useTelegramHint = (userId: string) => {
  const telegram = useTelegram();
  // Поки на згоду не відповіли, її банер на тому самому місці (або ось-ось зʼявиться).
  const consentPending = useSyncExternalStore(subscribeConsent, shouldAskConsent, waitOnServer);
  const [closed, setClosed] = useState(() => readHint(userId) === "dismissed");
  const [closing, setClosing] = useState(false);
  const [shown, setShown] = useState(false);
  useTelegramPolling();

  const known = telegram.loaded && telegram.available;
  const visible = known && !consentPending && !closed && (shown || !telegram.linked);
  if (visible && !shown) setShown(true);
  // Підключено ще до того, як підказку побачили: пропонувати нічого.
  if (known && telegram.linked && !shown && !closed) setClosed(true);
  const success = shown && telegram.linked;

  useEffect(() => {
    if (closed || success) writeHint(userId, "dismissed");
    else if (readHint(userId) === null) writeHint(userId, "pending");
  }, [userId, closed, success]);

  useEffect(() => {
    if (!success) return;
    const timer = window.setTimeout(() => setClosing(true), SUCCESS_MS);
    return () => window.clearTimeout(timer);
  }, [success]);

  /** Хрестик: памʼятаємо одразу, не чекаючи кінця руху. */
  const dismiss = useCallback(() => {
    writeHint(userId, "dismissed");
    setClosing(true);
  }, [userId]);
  const remove = useCallback(() => setClosed(true), []);

  return { telegram, visible, closing, success, dismiss, remove };
};
