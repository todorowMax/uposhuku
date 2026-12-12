import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { usePlacementFlow } from "@/components/placement/use-placement-flow";
import { ApiError } from "@/lib/auth/client";
import { placementComparisonStore, placementStore } from "@/lib/placement/client";
import { TIER_FLOOR } from "@/lib/placement/pricing";
import type { PlacementOverview } from "@/lib/placement/types";

const api = vi.hoisted(() => ({ load: vi.fn(), pay: vi.fn() }));
vi.mock("@/lib/placement/client", async () => {
  const { createStore } = await import("@/lib/store");
  return { loadPlacementOverview: api.load, startPlacementPayment: api.pay, placementComparisonStore: createStore(null), placementStore: createStore(null) };
});
vi.mock("@/lib/map/performers", () => ({ usePerformers: () => [] }));
vi.mock("@/lib/telemetry/track", () => ({ EVENTS: {}, track: vi.fn() }));

const previous = "2026-11-13";
const current = "2026-12-02";
const overview = (offerVersion: string): PlacementOverview => ({
  placement: { total: 0, tier: 1, paidTier: 1, grantedTier: null, prices: TIER_FLOOR, payments: [] },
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
  placementComparisonStore.set(null);
  placementStore.set(null);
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
    expect(api.pay).toHaveBeenCalledExactlyOnceWith(result.current.amount, current, 6);
  });

  it("скидає згоду й оновлює редакцію після відмови POST", async () => {
    const result = await checkout();
    api.load.mockResolvedValueOnce(overview(previous)).mockResolvedValue(overview(current));
    api.pay.mockRejectedValue(new ApiError("Оферта оновилася", "placement_offer_changed"));
    await act(() => result.current.pay());

    expect(api.pay).toHaveBeenCalledExactlyOnceWith(result.current.amount, previous, 6);
    expect(result.current).toMatchObject({ agreed: false, offerChanged: true, offerVersion: current, step: "checkout" });
  });

  it("після втрати відповіді знаходить створений рахунок і блокує повторну оплату", async () => {
    const result = await checkout();
    const pending = { id: "pin_test", amount: 3_000, status: "created" as const };
    api.load.mockResolvedValueOnce(overview(previous)).mockResolvedValue({ ...overview(previous), pendingInvoice: pending });
    api.pay.mockRejectedValue(new ApiError("Немає зв'язку"));
    await act(() => result.current.pay());
    expect(result.current.overview?.pendingInvoice).toEqual(pending);
    await act(() => result.current.pay());
    expect(api.pay).toHaveBeenCalledOnce();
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

describe("доплата за ручного мінімуму", () => {
  it("не відкриває оплату нижче ручного рівня і показує чесний прогноз першої частини доплати", async () => {
    const initial = overview(previous);
    initial.placement = {
      ...initial.placement,
      tier: 5,
      grantedTier: 5,
      prices: { ...TIER_FLOOR, 6: 150_000 },
    };
    placementStore.set(initial.placement);
    api.load.mockResolvedValue(initial);
    const result = await checkout();
    // Доплата в межах поточного діапазону дозволена, але рівня не піднімає: сервер не перевіряє котировку рівня.
    // Своя плитка: доплату не нав'язуємо, поки людина її не вибере.
    act(() => result.current.select(4));
    expect(result.current).toMatchObject({ canPay: false, amount: 0, tierAfter: 5 });
    act(() => result.current.setAmount(101));
    expect(result.current).toMatchObject({ canPay: true, amount: 101, tierAfter: 5 });

    act(() => result.current.select(6));
    expect(result.current).toMatchObject({ canPay: true, amount: 100_000, tierAfter: 5 });
    api.pay.mockRejectedValue(new ApiError("Банк не відповів"));
    await act(() => result.current.pay());
    expect(api.pay).toHaveBeenCalledExactlyOnceWith(100_000, previous, undefined);
  });

  it("скасовує оплату перед створенням рахунку, якщо вибраний рівень уже видала модерація", async () => {
    const result = await checkout();
    const upgraded = overview(previous);
    upgraded.placement = { ...upgraded.placement, grantedTier: 6, tier: 6 };
    api.load.mockResolvedValue(upgraded);

    await act(() => result.current.pay());
    expect(api.pay).not.toHaveBeenCalled();
    expect(result.current).toMatchObject({ agreed: false, step: "choose" });
  });
});

describe("вільна сума в діапазоні плитки", () => {
  it("дозволяє ввести суму вище правого краю повзунка найвищого діапазону", async () => {
    const result = await checkout();
    act(() => result.current.select(6));
    expect(result.current.range).toEqual({ min: 3000, max: 10_000 });
    act(() => result.current.setAmount(25_000));
    act(() => result.current.commitAmount(25_000));
    expect(result.current).toMatchObject({ amount: 25_000, selected: 6, canPay: true, tierAfter: 6 });
    act(() => result.current.setAmount(500_000));
    expect(result.current.amount).toBe(100_000);
  });

  it("тримає суму повзунка, переходить на наступну плитку на краю й платить вибрану суму", async () => {
    const result = await checkout();
    act(() => result.current.select(2));
    expect(result.current).toMatchObject({ amount: 100, tierAfter: 2, range: { min: 100, max: 700 } });

    act(() => result.current.setAmount(101));
    act(() => result.current.commitAmount(101));
    expect(result.current).toMatchObject({ amount: 101, selected: 2, tierAfter: 2 });

    act(() => result.current.setAmount(700));
    act(() => result.current.commitAmount(700));
    expect(result.current).toMatchObject({ amount: 700, selected: 4, tierAfter: 4, range: { min: 700, max: 3000 } });

    act(() => result.current.setAmount(150));
    act(() => result.current.commitAmount(150));
    expect(result.current).toMatchObject({ amount: 150, selected: 2 });

    act(() => result.current.setAgreed(true));
    api.pay.mockRejectedValue(new ApiError("Банк не відповів"));
    await act(() => result.current.pay());
    expect(api.pay).toHaveBeenCalledExactlyOnceWith(150, previous, 2);
  });
});

describe("доплата того, хто вже на карті", () => {
  const paid = () => {
    const initial = overview(previous);
    initial.placement = { ...initial.placement, total: 100, tier: 2, paidTier: 2 };
    placementStore.set(initial.placement);
    api.load.mockResolvedValue(initial);
  };

  it("відкривається на своїй плитці без нав'язаної доплати", async () => {
    paid();
    const result = await checkout();
    expect(result.current).toMatchObject({ selected: 2, amount: 0, canPay: false, total: 100, minAmount: 5, tierAfter: 2 });
    // Повзунок показує суму «разом»: від уже сплаченого до ціни наступної плитки.
    expect(result.current.range).toEqual({ min: 100, max: 700 });
  });

  it("набрана в полі доплата одразу йде в оплату, навіть без виходу з поля", async () => {
    paid();
    const result = await checkout();
    act(() => result.current.setAmount(104));
    expect(result.current).toMatchObject({ amount: 104, canPay: true, selected: 2 });
    act(() => result.current.setAgreed(true));
    api.pay.mockRejectedValue(new ApiError("Банк не відповів"));
    await act(() => result.current.pay());
    expect(api.pay).toHaveBeenCalledExactlyOnceWith(104, previous, undefined);
  });

  it("доплата нижче мінімальної не платиться, а після виходу з поля стає мінімальною", async () => {
    paid();
    const result = await checkout();
    act(() => result.current.setAmount(3));
    expect(result.current).toMatchObject({ amount: 3, canPay: false });
    act(() => result.current.commitAmount(3));
    expect(result.current).toMatchObject({ amount: 5, canPay: true, selected: 2 });
    // Повзунок на 112 «разом» дає доплату 12, і саме її платять.
    act(() => result.current.commitAmount(112 - 100));
    expect(result.current).toMatchObject({ amount: 12, canPay: true });
    act(() => result.current.commitAmount(null));
    expect(result.current).toMatchObject({ amount: 0, canPay: false, selected: 2 });
  });

  it("доплата, що доводить разом до ціни «Професійного», переводить вибір на нього", async () => {
    paid();
    const result = await checkout();
    act(() => result.current.commitAmount(600));
    expect(result.current).toMatchObject({ amount: 600, selected: 4, tierAfter: 4 });
    act(() => result.current.select(6));
    expect(result.current.amount).toBe(2_900);
  });
});

it("підставляє доплату з карти, враховує оновлення залишку й дозволяє прибрати суму", async () => {
  const own = { ...overview(current).placement, tier: 2, paidTier: 2, total: 100 } as const;
  placementStore.set(own);
  placementComparisonStore.set({ tier: 2, total: 105 });
  const { result } = renderHook(usePlacementFlow);
  await waitFor(() => expect(result.current.overview).toBeDefined());
  expect(result.current).toMatchObject({ amount: 6, selected: 2, step: "choose", agreed: false });
  act(() => placementStore.set({ ...own, total: 103 }));
  expect(result.current.amount).toBe(5);
  act(() => result.current.commitAmount(null));
  expect(result.current.amount).toBe(0);
  expect(api.pay).not.toHaveBeenCalled();
});
