import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { usePlacementFlow } from "@/components/placement/use-placement-flow";
import { ApiError } from "@/lib/auth/client";
import { TIER_FLOOR } from "@/lib/placement/pricing";
import type { PlacementOverview } from "@/lib/placement/types";

const api = vi.hoisted(() => ({ load: vi.fn(), pay: vi.fn() }));
vi.mock("@/lib/placement/client", async () => {
  const { createStore } = await import("@/lib/store");
  return { loadPlacementOverview: api.load, startPlacementPayment: api.pay, placementStore: createStore(null) };
});
vi.mock("@/lib/map/performers", () => ({ usePerformers: () => [] }));
vi.mock("@/lib/telemetry/track", () => ({ EVENTS: {}, track: vi.fn() }));

const previous = "2026-11-13";
const current = "2026-12-02";
const overview = (offerVersion: string): PlacementOverview => ({
  placement: { total: 0, tier: 1, prices: TIER_FLOOR, payments: [] },
  pendingInvoice: null,
  offerVersion,
});

const checkout = async () => {
  const { result } = renderHook(usePlacementFlow);
  await waitFor(() => expect(result.current.overview).toBeDefined());
  act(() => result.current.setStep("checkout"));
  act(() => result.current.setAgreed(true));
  return result;
};

beforeEach(() => {
  api.load.mockReset().mockResolvedValue(overview(previous));
  api.pay.mockReset();
});
afterEach(cleanup);

describe("згода з офертою розміщення", () => {
  it("вимагає нової згоди, якщо перед оплатою змінилася редакція", async () => {
    const result = await checkout();
    api.load.mockResolvedValue(overview(current));
    await act(() => result.current.pay());

    expect(api.pay).not.toHaveBeenCalled();
    expect(result.current).toMatchObject({ agreed: false, offerChanged: true, offerVersion: current, step: "checkout" });
    await act(() => result.current.pay());
    expect(api.pay).not.toHaveBeenCalled();

    api.pay.mockRejectedValue(new ApiError("Банк не відповів"));
    act(() => result.current.setAgreed(true));
    await act(() => result.current.pay());
    expect(api.pay).toHaveBeenCalledExactlyOnceWith(result.current.amount, current);
  });

  it("скидає згоду й оновлює редакцію після відмови POST", async () => {
    const result = await checkout();
    api.load.mockResolvedValueOnce(overview(previous)).mockResolvedValue(overview(current));
    api.pay.mockRejectedValue(new ApiError("Оферта оновилася", "placement_offer_changed"));
    await act(() => result.current.pay());

    expect(api.pay).toHaveBeenCalledExactlyOnceWith(result.current.amount, previous);
    expect(result.current).toMatchObject({ agreed: false, offerChanged: true, offerVersion: current, step: "checkout" });
  });

  it("скидає згоду після відновлення вкладки, навіть якщо редакція та сама", async () => {
    const result = await checkout();
    await act(async () => {
      window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
    });

    expect(result.current).toMatchObject({ agreed: false, offerChanged: false, offerVersion: previous });
    await act(() => result.current.pay());
    expect(api.pay).not.toHaveBeenCalled();
  });
});
