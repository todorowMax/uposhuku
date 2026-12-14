import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const nav = vi.hoisted(() => ({ pathname: "/p/me-abc", back: vi.fn(), replace: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({ back: nav.back, replace: nav.replace, push: nav.push }),
}));
vi.mock("@/lib/ui/use-layer-history", () => ({ afterLayerHistory: (run: () => void) => run() }));

import { openProfileStore, useCloseProfileThen, useOpenProfile, useRunAfterProfileClose } from "@/lib/profile/navigation";

it("перший клік із карти не запускає перехід до публічної сторінки", () => {
  nav.pathname = "/";
  const opener = renderHook(() => useOpenProfile());
  opener.result.current("me-abc");
  expect(nav.push).not.toHaveBeenCalled();
  expect(openProfileStore.get()).toBe("me-abc");
  openProfileStore.set(null);
});

describe("закрити профіль і лише потім відкрити чат", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    nav.pathname = "/p/me-abc";
    window.history.replaceState(null, "", nav.pathname);
    nav.back.mockClear();
    nav.replace.mockClear();
  });
  afterEach(() => {
    openProfileStore.set(null);
    window.history.replaceState(null, "", "/");
    vi.useRealTimers();
  });

  it("закриває екран карти без переходу і виконує дію один раз", () => {
    nav.pathname = "/";
    window.history.replaceState(null, "", "/");
    openProfileStore.set("me-abc");
    const then = vi.fn();
    const closer = renderHook(() => useCloseProfileThen());
    renderHook(() => useRunAfterProfileClose());
    act(() => closer.result.current(then));
    expect(openProfileStore.get()).toBeNull();
    expect(nav.back).not.toHaveBeenCalled();
    expect(nav.replace).not.toHaveBeenCalled();
    expect(then).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(then).toHaveBeenCalledTimes(1);
  });

  it("відкладене виконується, коли адреса вийшла з /p/…, і лише раз", () => {
    const then = vi.fn();
    const closer = renderHook(() => useCloseProfileThen());
    const watcher = renderHook(() => useRunAfterProfileClose());
    closer.result.current(then);
    expect(nav.replace).toHaveBeenCalledWith("/");
    vi.runAllTimers();
    expect(then).not.toHaveBeenCalled();

    nav.pathname = "/";
    watcher.rerender();
    vi.runAllTimers();
    expect(then).toHaveBeenCalledTimes(1);

    watcher.rerender();
    vi.runAllTimers();
    expect(then).toHaveBeenCalledTimes(1);
  });

  it("поки адреса профілю на місці, нічого не відкривається", () => {
    const then = vi.fn();
    renderHook(() => useCloseProfileThen()).result.current(then);
    const watcher = renderHook(() => useRunAfterProfileClose());
    watcher.rerender();
    vi.runAllTimers();
    expect(then).not.toHaveBeenCalled();
  });
});
