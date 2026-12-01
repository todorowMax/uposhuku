// lib/chat/role-groups.ts
//
// Поділ списку розмов за тим, з ким переписка: «Виконавці» це розмови, де я замовник, «Замовники» де я виконавець.

import type { ConversationDto } from "./types";

/** Значення це моя роль у розмові (`ConversationDto.role`); підписи в інтерфейсі називають другу сторону. */
export type RoleFilter = "all" | ConversationDto["role"];

type Sided = Pick<ConversationDto, "role">;

/** Перемикач має сенс, лише коли є переписки обох видів. */
export const hasBothRoles = (items: Sided[]): boolean => items.some((item) => item.role === "customer") && items.some((item) => item.role === "performer");

export const inRole = <T extends Sided>(items: T[], role: RoleFilter): T[] => (role === "all" ? items : items.filter((item) => item.role === role));
