// lib/server/permissions.ts
//
// «Що мені можна» одним місцем. `permissionsFor` віддає рішення по всіх діях (для GET /api/me/permissions), `permissionGate`
// перевіряє номер на маршруті й повертає той самий 409 `phone_required`, що й раніше `phoneGate`. Номер вимагається лише від замовника:
// виконавця (роль `performer`) ворота не чіпають. Борг комісії на маршрутах як і раніше перевіряє `feeGate` (порядок «спершу борг,
// потім номер» не змінюємо); тут він лише відображається в рішенні. Сервер лишається джерелом істини, клієнт тільки читає знімок.

import { ACTION_REQUIREMENTS, ACTIONS, type PermissionTypes } from "@/lib/permissions/types";
import { FEE_OVERDUE_CODE } from "@/lib/fees/codes";
import { PHONE_REQUIRED_CODE } from "@/lib/phone/codes";
import { feeRestrictionFor } from "./fee-gate";
import { featureEnabledFor } from "./features";
import { phoneStatus } from "./phone-repo";
import { phoneGate } from "./phone-gate";

type Person = { id: string; email: string };

/** Рішення для однієї дії за вже відомими обставинами: борг іде першим, як і на маршрутах. */
const decide = (action: PermissionTypes.Action, facts: { phoneRequired: boolean; feeOverdue: boolean }): PermissionTypes.Decision => {
  const need = ACTION_REQUIREMENTS[action];
  if (need.fee && facts.feeOverdue) return { allowed: false, reason: FEE_OVERDUE_CODE };
  if (need.phone && facts.phoneRequired) return { allowed: false, reason: PHONE_REQUIRED_CODE };
  return { allowed: true };
};

/** Знімок прав людини як замовника: усі дії з таблиці й стан телефона. */
export const permissionsFor = async (user: Person): Promise<PermissionTypes.Snapshot> => {
  const [enabled, status, restriction] = await Promise.all([featureEnabledFor("phone_verify", user.email), phoneStatus(user.id), feeRestrictionFor(user)]);
  const facts = { phoneRequired: enabled && !status.verified, feeOverdue: restriction !== null };
  const actions = Object.fromEntries(ACTIONS.map((action) => [action, decide(action, facts)])) as Record<PermissionTypes.Action, PermissionTypes.Decision>;
  return { actions, phone: { verified: status.verified, mask: status.mask } };
};

/**
 * Ворота номера для дії: готова відповідь 409 `phone_required` або null. `role` це роль людини в цій дії (розмова, угода):
 * виконавця номер не стосується. Дії без вимоги номера (`request.create`) завжди проходять.
 */
export const permissionGate = async (user: Person, action: PermissionTypes.Action, role: "customer" | "performer" = "customer"): Promise<Response | null> => {
  if (role !== "customer" || !ACTION_REQUIREMENTS[action].phone) return null;
  return phoneGate(user);
};
