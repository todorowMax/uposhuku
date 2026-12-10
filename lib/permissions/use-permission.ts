"use client";

// lib/permissions/use-permission.ts
//
// `usePermission(action)`: чи можна людині цю дію зараз і чому ні. Гість і незавершене завантаження дають `allowed: true`:
// наперед забороняємо лише те, що сервер уже сказав; усе інше він перевірить на самій дії.

import { useEffect } from "react";
import { sessionStore } from "@/lib/auth/client";
import { onRealtime } from "@/lib/realtime/client";
import { useStore } from "@/lib/store";
import { forgetPermissions, loadPermissions, permissionsStore } from "./client";
import type { PermissionTypes } from "./types";

export namespace UsePermissionTypes {
  export type Result = { allowed: boolean; reason?: PermissionTypes.Reason; loading: boolean };
}

export const usePermission = (action: PermissionTypes.Action): UsePermissionTypes.Result => {
  const snapshot = useStore(permissionsStore);
  const session = useStore(sessionStore);
  const signedIn = session.status === "user";

  useEffect(() => {
    if (!signedIn) {
      forgetPermissions();
      return;
    }
    if (permissionsStore.get() === null) void loadPermissions();
    // Бот прийняв номер: права змінились, список відгуків відкривається без перезавантаження сторінки.
    return onRealtime((event) => {
      if (event.t === "phone") void loadPermissions();
    });
  }, [signedIn]);

  if (!signedIn) return { allowed: true, loading: session.status === "loading" };
  const decision = snapshot?.actions[action];
  if (!decision) return { allowed: true, loading: true };
  return { allowed: decision.allowed, ...(decision.reason ? { reason: decision.reason } : {}), loading: false };
};
