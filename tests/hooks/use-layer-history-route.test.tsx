import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useLayerHistory } from "@/lib/ui/use-layer-history";

/** Натиск «назад»: jsdom рухає історію асинхронно, чекаємо popstate. */
const back = () =>
  act(
    () =>
      new Promise<void>((resolve) => {
        window.addEventListener("popstate", () => resolve(), { once: true });
        window.history.back();
      }),
  );

afterEach(cleanup);

describe("шар і адреса, відкрита поверх нього", () => {
  it("повернення з адреси на запис шару (профіль з чату) шар не закриває; наступне «назад» закриває", async () => {
    const close = vi.fn();
    renderHook(() => useLayerHistory(true, close));
    // Перехід маршрутизатора: свій запис без позначки шару.
    window.history.pushState({}, "", "/p/me-u1");
    await back();
    expect(window.location.pathname).toBe("/");
    expect(close).not.toHaveBeenCalled();
    await back();
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("старий запис того самого шару (лишився в історії) за свій не вважаємо: «назад» закриває", async () => {
    const close = vi.fn();
    const view = renderHook(({ open }) => useLayerHistory(open, close), { initialProps: { open: true } });
    // Шар закрили, поки зверху стояла інша адреса: його запис лишився.
    window.history.pushState({}, "", "/p/me-u1");
    view.rerender({ open: false });
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 5)));
    await back();
    expect(close).not.toHaveBeenCalled();
    // Той самий шар відкрито знову поверх старого запису.
    view.rerender({ open: true });
    await back();
    expect(close).toHaveBeenCalledTimes(1);
  });
});
