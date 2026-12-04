import { z } from "zod";
import { callApi } from "@/lib/deals/client";
import type { AdminUsersTypes } from "./users.types";

const pageShape = z.object({
  items: z.array(z.object({ id: z.string(), name: z.string().nullable(), registeredAt: z.number(), published: z.boolean().nullable(), hidden: z.boolean(), hiddenReason: z.string().nullable() })),
  next: z.string().nullable(),
});

export const fetchAdminUsers = async (input: { before: string | null; filter: AdminUsersTypes.Filter; q: string }): Promise<AdminUsersTypes.Page> => {
  const params = new URLSearchParams({ status: input.filter });
  if (input.q) params.set("q", input.q);
  if (input.before) params.set("before", input.before);
  return pageShape.parse(await callApi<unknown>(`/api/admin/users?${params}`, { cache: "no-store" }));
};

export const moderateAdminProfile = async (id: string, change: { action: "hide"; reason: string } | { action: "unhide" }) => {
  await callApi<unknown>(`/api/admin/users/${encodeURIComponent(id)}/profile`, { method: "PATCH", body: JSON.stringify(change) });
};
