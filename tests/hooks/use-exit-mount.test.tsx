import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EXIT_HOLD_MS, useExitMount } from "@/lib/ui/use-exit-mount";

describe("useExitMount", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("тримає останнє значення на час виходу й знімає після", () => {
    const { result, rerender } = renderHook(({ value }) => useExitMount(value), { initialProps: { value: "a" as string | null } });
    expect(result.current).toEqual({ shown: "a", open: true });
    rerender({ value: null });
    expect(result.current).toEqual({ shown: "a", open: false });
    act(() => vi.advanceTimersByTime(EXIT_HOLD_MS));
    expect(result.current).toEqual({ shown: null, open: false });
  });

  it("повторне відкриття до кінця виходу скасовує зняття", () => {
    const { result, rerender } = renderHook(({ value }) => useExitMount(value), { initialProps: { value: "a" as string | null } });
    rerender({ value: null });
    rerender({ value: "b" });
    act(() => vi.advanceTimersByTime(EXIT_HOLD_MS * 2));
    expect(result.current).toEqual({ shown: "b", open: true });
  });
});
