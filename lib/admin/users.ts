import type { AdminUsersTypes } from "./users.types";

export const adminUserHref = (id: string) => `/admin/users/${encodeURIComponent(id)}`;
export const adminUserName = (name: string | null) => name || "Користувач без імені";

export const encodeAdminUsersCursor = ({ registeredAt, id }: AdminUsersTypes.Row) => `${registeredAt}:${id}`;

export const parseAdminUsersCursor = (cursor: string): AdminUsersTypes.Cursor | null => {
  const match = /^(\d{1,15}):([\w-]{1,64})$/.exec(cursor);
  return match ? { at: Number(match[1]), id: match[2] } : null;
};
