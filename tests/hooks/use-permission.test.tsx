import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ call: vi.fn() }));
vi.mock("@/lib/deals/client", () => ({ callApi: api.call }));

import { ApiError, sessionStore } from "@/lib/auth/client";
import { forgetPermissions, loadPermissions, permissionsStore, reloadAfterRefusal } from "@/lib/permissions/client";
import { ACTIONS, type PermissionTypes } from "@/lib/permissions/types";
import { usePermission } from "@/lib/permissions/use-permission";

// Права з сервера: хук читає знімок `/api/me/permissions`; гість і завантаження не блокують, відмова 409 перечитує знімок.

const snapshot = (blocked: boolean): PermissionTypes.Snapshot => ({
  actions: Object.fromEntries(ACTIONS.map((action) => [action, blocked && action === "request.responses.read" ? { allowed: false, reason: "phone_required" } : { allowed: true }])) as PermissionTypes.Snapshot["actions"],
  phone: { verified: !blocked, mask: null },
});
const signIn = () => sessionStore.set({ status: "user", user: { id: "u", email: "u@example.com", name: null } } as never);

beforeEach(() => {
  api.call.mockReset();
  forgetPermissions();
  sessionStore.set({ status: "guest" });
});
afterEach(cleanup);

describe("usePermission", () => {
  it("гість: дозволено без запиту", () => {
    const hook = renderHook(() => usePermission("request.responses.read"));
    expect(hook.result.current).toEqual({ allowed: true, loading: false });
    expect(api.call).not.toHaveBeenCalled();
  });

  it("увійшов: спершу loading, потім причина phone_required; після підтвердження знімок оновлюється", async () => {
    api.call.mockResolvedValue(snapshot(true));
    signIn();
    const hook = renderHook(() => usePermission("request.responses.read"));
    expect(hook.result.current.loading).toBe(true);
    await waitFor(() => expect(hook.result.current).toEqual({ allowed: false, reason: "phone_required", loading: false }));
    api.call.mockResolvedValue(snapshot(false));
    await act(async () => void (await loadPermissions()));
    expect(hook.result.current).toEqual({ allowed: true, loading: false });
  });

  it("вихід стирає знімок, а відмова phone_required перечитує його", async () => {
    api.call.mockResolvedValue(snapshot(false));
    signIn();
    const hook = renderHook(() => usePermission("deal.accept"));
    await waitFor(() => expect(hook.result.current.loading).toBe(false));
    api.call.mockClear();
    api.call.mockResolvedValue(snapshot(true));
    await act(async () => reloadAfterRefusal(new ApiError("x", "phone_required")));
    await waitFor(() => expect(api.call).toHaveBeenCalledTimes(1));
    reloadAfterRefusal(new ApiError("x", "other"));
    expect(api.call).toHaveBeenCalledTimes(1);
    act(() => sessionStore.set({ status: "guest" }));
    await waitFor(() => expect(permissionsStore.get()).toBeNull());
  });
});
