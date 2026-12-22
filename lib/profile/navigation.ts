"use client";

// lib/profile/navigation.ts
//
// Відкриття з карти використовує стан екрана і спільну історію шарів.
// /p/[id] лишається адресою для прямих посилань на публічну сторінку.

import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect } from "react";
import { markPerformerProfileOpening } from "@/lib/telemetry/first-visit";
import type { FirstVisitTypes } from "@/lib/telemetry/first-visit.types";
import { createStore, useStore } from "@/lib/store";
import { afterLayerHistory } from "@/lib/ui/use-layer-history";

export const openProfileStore = createStore<string | null>(null);

const openProfile = (id: string, source: FirstVisitTypes.ProfileSource = "other") => {
  if (openProfileStore.get() === id) return;
  markPerformerProfileOpening(id, source);
  openProfileStore.set(id);
};

export const useOpenProfile = () => openProfile;

export const useCloseProfile = () => {
  const router = useRouter();
  return useCallback(() => {
    if (openProfileStore.get() !== null) openProfileStore.set(null);
    else if (isProfilePath(window.location.pathname)) router.replace("/");
  }, [router]);
};

/** Чат не відкриваємо, поки екран профілю ще стоїть під ним. */
let afterClose: (() => void) | null = null;

export const isProfilePath = (pathname: string) => pathname.startsWith("/p/");

/** Закрити профіль і лише потім виконати `then` (наприклад, відкрити чат з цим виконавцем). */
export const useCloseProfileThen = () => {
  const close = useCloseProfile();
  return useCallback(
    (then: () => void) => {
      afterClose = then;
      close();
    },
    [close],
  );
};

/**
 * Чекає, доки екран профілю закриється й історія шарів завершить оновлення.
 * Монтується один раз у шаблоні карти.
 */
export const useRunAfterProfileClose = () => {
  const pathname = usePathname();
  const profile = useStore(openProfileStore);
  useEffect(() => {
    if (profile !== null || isProfilePath(pathname) || !afterClose) return;
    const run = afterClose;
    afterClose = null;
    setTimeout(() => afterLayerHistory(run), 0);
  }, [pathname, profile]);
};
