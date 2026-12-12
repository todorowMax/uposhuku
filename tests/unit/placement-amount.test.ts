import { describe, expect, it } from "vitest";
import { bandAfter, bandRange, canPayTopUp, defaultBand, defaultTopUp, normalizeTopUp } from "@/lib/placement/amount";
import { MAX_PAYMENT, MIN_PAYMENT, MIN_TOP_UP, minPaymentFor, placementTopUp, TIER_FLOOR } from "@/lib/placement/pricing";

const prices = TIER_FLOOR;

describe("сума доплати за розміщення", () => {
  it("перша оплата від MIN_PAYMENT, доплата від MIN_TOP_UP", () => {
    expect(minPaymentFor(0)).toBe(MIN_PAYMENT);
    expect(minPaymentFor(100)).toBe(MIN_TOP_UP);
    expect(canPayTopUp(MIN_TOP_UP - 1, 100)).toBe(false);
    expect(canPayTopUp(MIN_TOP_UP, 100)).toBe(true);
    expect(MIN_TOP_UP).toBe(5);
    expect(canPayTopUp(12, 100)).toBe(true);
    expect(canPayTopUp(12, 0)).toBe(false);
    expect(canPayTopUp(MAX_PAYMENT + 1, 100)).toBe(false);
  });

  it("при відкритті вибрано плитку чинного рівня й доплати немає; новому — «Топ»", () => {
    expect(defaultBand(2)).toBe(2);
    expect(defaultBand(3)).toBe(2);
    expect(defaultBand(5)).toBe(4);
    expect(defaultBand(1)).toBe(6);
    expect(defaultTopUp(2, { current: 2, total: 100, prices })).toBe(0);
    expect(defaultTopUp(4, { current: 2, total: 100, prices })).toBe(prices[4] - 100);
    expect(defaultTopUp(6, { current: 1, total: 0, prices })).toBe(prices[6]);
  });

  it("повзунок рахує суму «разом»: доплата = значення мінус сплачене", () => {
    expect(bandRange(2, 100, prices)).toEqual({ min: 100, max: prices[4] });
    expect(bandRange(4, 100, prices)).toEqual({ min: prices[4], max: prices[6] });
    expect(bandRange(6, 100, prices)).toEqual({ min: prices[6], max: 10_000 });
    expect(bandRange(2, 0, prices)).toEqual({ min: 100, max: prices[4] });
  });

  it("введена доплата підрізається до меж, порожньо чи нуль — доплату не вибрано", () => {
    expect(normalizeTopUp(null, 100)).toBeNull();
    expect(normalizeTopUp(0, 100)).toBeNull();
    expect(normalizeTopUp(2, 100)).toBe(MIN_TOP_UP);
    expect(normalizeTopUp(3, 100)).toBe(5);
    expect(normalizeTopUp(12.4, 100)).toBe(12);
    expect(normalizeTopUp(12, 0)).toBe(MIN_PAYMENT);
    expect(normalizeTopUp(1_000_000, 100)).toBe(MAX_PAYMENT);
  });

  it("плитка після доплати — за сумою «разом», не нижче за чинну", () => {
    expect(bandAfter(100, { current: 2, total: 100, prices })).toBe(2);
    expect(bandAfter(prices[4] - 100, { current: 2, total: 100, prices })).toBe(4);
    expect(bandAfter(prices[6] - 100, { current: 2, total: 100, prices })).toBe(6);
    expect(bandAfter(100, { current: 4, total: 0, prices })).toBe(4);
  });

  it("найменша доплата до рівня не менша за мінімальну оплату", () => {
    expect(placementTopUp(4, 100, prices)).toBe(prices[4] - 100);
    expect(placementTopUp(2, 100, prices)).toBe(MIN_TOP_UP);
    expect(placementTopUp(2, 0, prices)).toBe(MIN_PAYMENT);
  });
});
