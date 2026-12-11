"use client";

import dynamic from "next/dynamic";
import { useEffect } from "react";
import { sessionStore } from "@/lib/auth/client";
import { placementOpenStore } from "@/lib/placement/client";
import { useStore } from "@/lib/store";
import { useExitMount } from "@/lib/ui/use-exit-mount";
import { usePlacementReturn } from "./use-placement-return";

// Саму панель (вибір рівня, оплата, результат) вантажимо, коли вона відкривається.
// Повернення з оплати (`?placement=`) читає хук тут, тому він живе в layout одразу.
const PlacementScreen = dynamic(() => import("./placement-panel").then((module) => module.PlacementScreen), { ssr: false });

/** Приводить «Стати на карту» в дію: відкриття зі сховища й повернення з банку. Сама панель у `placement-panel.tsx`. */
export const PlacementPanel = () => {
  const open = useStore(placementOpenStore);
  const session = useStore(sessionStore);
  const { state: returnState, invoice, check, dismiss } = usePlacementReturn();
  // Панель закрили: результат повернення більше не показуємо.
  useEffect(() => {
    if (!open && returnState) dismiss();
  }, [open, returnState, dismiss]);
  const screen = useExitMount(open && session.status === "user");
  if (!screen.shown) return null;
  return <PlacementScreen returnState={returnState} invoice={invoice} check={check} dismiss={dismiss} />;
};
