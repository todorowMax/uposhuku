import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { usePhoneVerifySheet } from "@/components/phone/use-phone-verify-sheet";
import { ApiError } from "@/lib/auth/client";
import type * as AuthClient from "@/lib/auth/client";

const phone = vi.hoisted(() => ({ load: vi.fn(), start: vi.fn(), settle: vi.fn() }));
vi.mock("@/lib/auth/client", async (importOriginal) => {
  const original = await importOriginal<typeof AuthClient>();
  const { createStore } = await import("@/lib/store");
  return { ...original, sessionStore: createStore({ status: "user" }) };
});
vi.mock("@/lib/phone/client", async () => {
  const { createStore } = await import("@/lib/store");
  const phoneSheetStore = createStore<{ settle: (done: boolean) => void } | null>(null);
  const phoneStatusStore = createStore<{ verified: boolean; mask: string | null; required: boolean; verifiedAt: number | null } | null>({ verified: false, mask: null, required: true, verifiedAt: null });
  return {
    phoneSheetStore,
    phoneStatusStore,
    loadPhoneStatus: phone.load,
    startPhoneVerify: phone.start,
    usePhoneStatus: () => phoneStatusStore.get(),
  };
});

beforeEach(async () => {
  const { phoneSheetStore, phoneStatusStore } = await import("@/lib/phone/client");
  phoneStatusStore.set({ verified: false, mask: null, required: true, verifiedAt: null });
  phoneSheetStore.set({ settle: phone.settle } as never);
  phone.load.mockReset().mockResolvedValue({ verified: false, mask: null, required: true, verifiedAt: null });
  phone.start.mockReset();
  phone.settle.mockReset();
});
afterEach(cleanup);

describe("шторка підтвердження телефона", () => {
  it("номер уже підтверджено в іншому місці: 409 при старті закриває шторку й повертає дію", async () => {
    phone.start.mockRejectedValue(new ApiError("Номер уже підтверджено"));
    phone.load.mockResolvedValue({ verified: true, mask: "+380 ** *** 00 00", required: true, verifiedAt: 1 });
    const { result } = renderHook(usePhoneVerifySheet);
    await act(() => result.current.start());
    await waitFor(() => expect(phone.settle).toHaveBeenCalledExactlyOnceWith(true));
    expect(result.current.error).toBeNull();
  });

  it("інша помилка старту лишається в шторці", async () => {
    phone.start.mockRejectedValue(new ApiError("Бот недоступний"));
    const { result } = renderHook(usePhoneVerifySheet);
    await act(() => result.current.start());
    expect(phone.settle).not.toHaveBeenCalled();
    expect(result.current.error).toBe("Бот недоступний");
  });
});
