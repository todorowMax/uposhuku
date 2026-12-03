import { cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FirstStepsHub as FirstStepsHubType } from "@/components/first-steps/first-steps-hub";
import type { useFirstSteps as useFirstStepsType } from "@/components/first-steps/use-first-steps";

vi.mock("@/components/map/use-first-steps-availability", () => ({ useFirstStepsAvailability: () => true }));
vi.mock("@/components/first-steps/use-first-steps-motion", () => ({
  useFirstStepsMotion: () => ({
    triggerRef: { current: null },
    panelRef: { current: null },
    innerRef: { current: null },
    close: (done: () => void) => done(),
  }),
}));

const completionKey = "findlyfy:first-steps:completed";
let Hub: typeof FirstStepsHubType;
let useFirstSteps: typeof useFirstStepsType;

beforeEach(async () => {
  localStorage.clear();
  vi.resetModules();
  vi.stubGlobal("ResizeObserver", class {
    observe() {}
    disconnect() {}
  });
  Hub = (await import("@/components/first-steps/first-steps-hub")).FirstStepsHub;
  useFirstSteps = (await import("@/components/first-steps/use-first-steps")).useFirstSteps;
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const launcher = () => screen.getByRole("button", { name: /Перші кроки, прочитано/ });

describe("завершення списку перших кроків", () => {
  it("звичайне закриття лишає кнопку запуску й дозволяє відкрити список знову", () => {
    render(<Hub />);
    fireEvent.click(launcher());
    fireEvent.click(screen.getByRole("button", { name: "Закрити перші кроки" }));
    expect(localStorage.getItem(completionKey)).toBeNull();
    fireEvent.click(launcher());
    expect(screen.getByRole("button", { name: "Завершити" })).toBeTruthy();
  });

  it("ховає список і кнопку, повертає фокус на карту та зберігає вибір після нового завантаження", async () => {
    render(<><button className="legend-button" type="button">Про сервіс</button><Hub /></>);
    const customer = renderHook(() => useFirstSteps("customer"));
    fireEvent.click(launcher());
    fireEvent.click(screen.getByRole("button", { name: "Завершити" }));
    expect(screen.queryByRole("button", { name: /Перші кроки, прочитано/ })).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(customer.result.current.dismissed).toBe(false);
    expect(localStorage.getItem(completionKey)).toBe("1");
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Про сервіс" })));

    cleanup();
    vi.resetModules();
    const { FirstStepsHub } = await import("@/components/first-steps/first-steps-hub");
    render(<FirstStepsHub />);
    expect(screen.queryByRole("button", { name: /Перші кроки, прочитано/ })).toBeNull();
  });

  it("ховає кнопку в поточній вкладці, якщо сховище відхиляє запис", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("storage unavailable"); });
    render(<Hub />);
    fireEvent.click(launcher());
    fireEvent.click(screen.getByRole("button", { name: "Завершити" }));
    expect(screen.queryByRole("button", { name: /Перші кроки, прочитано/ })).toBeNull();
  });
});
