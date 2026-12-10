// lib/permissions/types.ts
//
// Дії, на які сервер каже «можна чи ні» (lib/server/permissions.ts), і їхній обмін з клієнтом (GET /api/me/permissions,
// хук usePermission). Імена дій фіксовані: їх бачать і маршрути, і інтерфейс. Це лише типи й таблиця вимог, без серверного коду.

import { FEE_OVERDUE_CODE } from "@/lib/fees/codes";
import { PHONE_REQUIRED_CODE } from "@/lib/phone/codes";

export const ACTIONS = [
  "request.create",
  "request.responses.read",
  "request.responses.update",
  "conversation.create",
  "conversation.messages.read",
  "conversation.messages.send",
  "deal.propose",
  "deal.accept",
] as const;

/** Причини відмови збігаються з кодами 409, які вже віддають ворота (`phone_required`, `fee_overdue`). */
export const PERMISSION_REASONS = [PHONE_REQUIRED_CODE, FEE_OVERDUE_CODE] as const;

export namespace PermissionTypes {
  export type Action = (typeof ACTIONS)[number];
  export type Reason = (typeof PERMISSION_REASONS)[number];
  export type Decision = { allowed: boolean; reason?: Reason };
  /** Вимоги дії: потрібен підтверджений телефон замовника; дія упирається в борг комісії. */
  export type Requirement = { phone: boolean; fee: boolean };
  /** Відповідь `GET /api/me/permissions`. */
  export type Snapshot = {
    actions: Record<Action, Decision>;
    phone: { verified: boolean; mask: string | null };
  };
}

/** Що потрібно для кожної дії (див. таблицю в docs/tasks/2026-12-10-phone-at-responses-permissions.md). */
export const ACTION_REQUIREMENTS: Record<PermissionTypes.Action, PermissionTypes.Requirement> = {
  "request.create": { phone: false, fee: true },
  "request.responses.read": { phone: true, fee: false },
  "request.responses.update": { phone: true, fee: false },
  "conversation.create": { phone: true, fee: true },
  "conversation.messages.read": { phone: true, fee: false },
  "conversation.messages.send": { phone: true, fee: false },
  "deal.propose": { phone: true, fee: true },
  "deal.accept": { phone: true, fee: true },
};

export const isAction = (value: unknown): value is PermissionTypes.Action => typeof value === "string" && (ACTIONS as readonly string[]).includes(value);
