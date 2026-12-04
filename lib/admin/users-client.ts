import { z } from "zod";
import { callApi } from "@/lib/deals/client";
import type { AdminUsersTypes } from "./users.types";

const pageShape = z.object({
  items: z.array(z.object({ id: z.string(), name: z.string().nullable(), registeredAt: z.number(), published: z.boolean().nullable() })),
  next: z.string().nullable(),
});

export const fetchAdminUsers = async (before: string): Promise<AdminUsersTypes.Page> => {
  const result = await callApi<unknown>(`/api/admin/users?before=${encodeURIComponent(before)}`, { cache: "no-store" });
  return pageShape.parse(result);
};
