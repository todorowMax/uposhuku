import type { listPlacementGrantHistory, searchPlacementPeople } from "@/lib/server/admin-placement-repo";

const call = async <T>(path: string, body?: object): Promise<T> => {
  const response = await fetch(path, {
    cache: "no-store",
    ...(body && { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
  });
  const result = await response.json() as { detail?: string; title?: string } & T;
  if (!response.ok) throw new Error(result.detail || result.title || "Не вдалося виконати дію.");
  return result;
};

const grantPath = (userId: string) => `/api/admin/placements/${encodeURIComponent(userId)}/grant`;

export const savePlacementGrant = (userId: string, body: { tier: number | null; reason: string; totp: string; expectedId: number }) =>
  call<{ saved: true }>(grantPath(userId), body);

export const searchPlacementAccounts = (query: string) => call<Awaited<ReturnType<typeof searchPlacementPeople>>>("/api/admin/placements/search", { query });

export const loadPlacementGrantHistory = (userId: string, before: number | null) =>
  call<Awaited<ReturnType<typeof listPlacementGrantHistory>>>(`${grantPath(userId)}${before === null ? "" : `?before=${before}`}`);

export const reconcilePlacementReserve = (id: string, body: { bankInvoiceId?: string; totp: string }) =>
  call<{ status: string }>(`/api/admin/placements/invoices/${encodeURIComponent(id)}/recover`, body);
