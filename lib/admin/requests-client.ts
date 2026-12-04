import { z } from "zod";
import { callApi } from "@/lib/deals/client";
import type { AdminRequestsTypes } from "./requests";

const pageShape = z.object({
  items: z.array(z.object({
    id: z.string(), text: z.string(), authorId: z.string(), authorName: z.string().nullable(),
    state: z.enum(["open", "closed", "expired", "hidden"]), createdAt: z.number(), responses: z.number(), hiddenReason: z.string().nullable(),
  })),
  next: z.string().nullable(),
});

export const fetchAdminRequests = async (input: { before: string | null; filter: AdminRequestsTypes.Filter; q: string }): Promise<AdminRequestsTypes.Page> => {
  const params = new URLSearchParams({ status: input.filter });
  if (input.q) params.set("q", input.q);
  if (input.before) params.set("before", input.before);
  return pageShape.parse(await callApi<unknown>(`/api/admin/requests?${params}`));
};

export const moderateAdminRequest = async (id: string, change: { action: "hide"; reason: string } | { action: "unhide" }) => {
  await callApi<unknown>(`/api/admin/requests/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(change) });
};
