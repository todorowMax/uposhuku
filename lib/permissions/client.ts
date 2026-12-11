"use client";

// lib/permissions/client.ts
//
// Права людини в браузері: останній знімок `GET /api/me/permissions` і його перезавантаження. Клієнт лише підказує наперед
// (показати «Підтвердіть номер» замість списку), а кожну дію все одно перевіряє сервер. Знімок перечитується на вході й виході
// (hook `usePermission`), після підтвердження номера (подія реалтайму `{ t: "phone" }`, закриття шторки номера) і після будь-якої
// відмови 409 `phone_required` чи `fee_overdue`.

import { ApiError } from "@/lib/auth/client";
import { callApi } from "@/lib/deals/client";
import { FEE_OVERDUE_CODE } from "@/lib/fees/codes";
import { PHONE_REQUIRED_CODE } from "@/lib/phone/codes";
import { createStore } from "@/lib/store";
import type { PermissionTypes } from "./types";

/** Останній відомий знімок; null, поки не завантажено (або гість). */
export const permissionsStore = createStore<PermissionTypes.Snapshot | null>(null);

let inflight: Promise<PermissionTypes.Snapshot | null> | null = null;
/** Лічильник «забування»: відповідь, що прийшла вже після виходу, у сховище не потрапляє. */
let epoch = 0;

/** Одночасні виклики ділять один запит. Помилка мережі лишає попередній знімок. */
export const loadPermissions = (): Promise<PermissionTypes.Snapshot | null> => {
  const started = epoch;
  inflight ??= callApi<PermissionTypes.Snapshot>("/api/me/permissions")
    .then((snapshot) => {
      if (started === epoch) permissionsStore.set(snapshot);
      return snapshot;
    })
    .catch(() => null)
    .finally(() => {
      inflight = null;
    });
  return inflight;
};

export const forgetPermissions = () => {
  epoch += 1;
  inflight = null;
  permissionsStore.set(null);
};

/** Відмова сервера через номер чи борг означає, що знімок застарів: перечитуємо його. */
export const reloadAfterRefusal = (error: unknown) => {
  if (error instanceof ApiError && (error.code === PHONE_REQUIRED_CODE || error.code === FEE_OVERDUE_CODE)) void loadPermissions();
};
