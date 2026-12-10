import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SpecialistCoverage } from "@/components/composer/parts/specialist-coverage";
import { offMapTagsStore, specialistsTotalStore } from "@/lib/map/performers";

// Рядок «На карті N із M» розкривається у вікно: що означає, скільки поза картою, теги; закривається трьома способами.

vi.mock("@/components/composer/use-specialist-filters", () => ({
  useSpecialistFilters: () => ({ mode: "performers", active: 0, selectedGroups: [], shown: 0 }),
}));

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  specialistsTotalStore.set(6);
  offMapTagsStore.set([{ id: "logo", label: "Логотипи", count: 3 }]);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const toggle = () => screen.getByRole("button", { name: /Що означає|Закрити пояснення/ });

describe("SpecialistCoverage window", () => {
  it("закритий не показує вікна, відкритий показує пояснення й теги", async () => {
    render(<SpecialistCoverage />);
    expect(screen.queryByRole("region")).toBeNull();
    expect(toggle().getAttribute("aria-expanded")).toBe("false");
    await act(async () => fireEvent.click(toggle()));
    expect(screen.getByRole("region").textContent).toContain("Логотипи");
    expect(toggle().getAttribute("aria-expanded")).toBe("true");
  });

  it("Escape закриває й повертає фокус на кнопку", async () => {
    render(<SpecialistCoverage />);
    await act(async () => fireEvent.click(toggle()));
    await act(async () => fireEvent.keyDown(document.body, { key: "Escape" }));
    expect(screen.queryByRole("region")).toBeNull();
    expect(document.activeElement).toBe(toggle());
  });

  it("клік поза вікном закриває", async () => {
    render(<SpecialistCoverage />);
    await act(async () => fireEvent.click(toggle()));
    await act(async () => fireEvent.pointerDown(document.body));
    expect(screen.queryByRole("region")).toBeNull();
  });

  it("клік усередині вікна не закриває", async () => {
    render(<SpecialistCoverage />);
    await act(async () => fireEvent.click(toggle()));
    await act(async () => fireEvent.pointerDown(screen.getByRole("region")));
    expect(screen.getByRole("region")).toBeTruthy();
  });

  it("розкривається і кліком по самій плашці з текстом", async () => {
    render(<SpecialistCoverage />);
    expect(screen.queryByRole("region")).toBeNull();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: /На карті/ })));
    expect(screen.getByRole("region").textContent).toContain("Логотипи");
    // Розкритий рядок уже не кнопка: повторний клік по тексту нічого не перемикає.
    expect(screen.queryByRole("button", { name: /На карті/ })).toBeNull();
  });
});
