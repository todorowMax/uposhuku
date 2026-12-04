import type { AdminUsersTypes } from "./users.types";

export const adminUserHref = (id: string) => `/admin/users/${encodeURIComponent(id)}`;
export const adminUserName = (name: string | null) => name || "Користувач без імені";

export const encodeAdminUsersCursor = ({ registeredAt, id }: AdminUsersTypes.Row) => `${registeredAt}:${id}`;

export const parseAdminUsersCursor = (cursor: string): AdminUsersTypes.Cursor | null => {
  const match = /^(\d{1,15}):([\w-]{1,64})$/.exec(cursor);
  return match ? { at: Number(match[1]), id: match[2] } : null;
};

export const USER_FILTERS: { value: AdminUsersTypes.Filter; label: string }[] = [
  { value: "all", label: "Усі" },
  { value: "published", label: "Опубліковані" },
  { value: "unpublished", label: "Не опубліковані" },
  { value: "hidden", label: "Приховані" },
];

export const isUserFilter = (value: unknown): value is AdminUsersTypes.Filter => USER_FILTERS.some((item) => item.value === value);

export const userState = (row: Pick<AdminUsersTypes.Row, "published" | "hidden">): AdminUsersTypes.State => (row.hidden ? "hidden" : row.published ? "published" : "unpublished");

export const USER_STATE_LABEL: Record<AdminUsersTypes.State, string> = { published: "Опубліковано", unpublished: "Не опубліковано", hidden: "Прихований" };
