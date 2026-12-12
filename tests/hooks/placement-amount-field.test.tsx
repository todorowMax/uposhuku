import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PlacementTiers } from "@/components/placement/parts/placement-tiers";

// Повзунок Radix міряє себе через ResizeObserver, якого в jsdom немає.
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
afterEach(cleanup);

const props = (amount: number) => ({
  current: 2 as const, total: 100, selected: 2 as const, needed: (tier: number) => (tier === 2 ? 100 : tier === 4 ? 600 : 2_900),
  range: { min: 100, max: 700 }, amount, minAmount: 100, tierAfter: 2 as const, photo: "", name: "Макс",
  onSelect: vi.fn(), onAmount: vi.fn(), onCommit: vi.fn(),
});

describe("поле доплати за розміщення", () => {
  it("звичайне текстове поле з цифровою клавіатурою, без нативного спінера", () => {
    render(<PlacementTiers {...props(0)} />);
    const input = screen.getByLabelText("Доплата, ₴");
    expect(input.getAttribute("type")).toBe("text");
    expect(input.getAttribute("inputmode")).toBe("numeric");
    expect(screen.getByText("Мінімальна доплата 100 ₴")).toBeTruthy();
    expect(screen.getByText("сплачено 100 ₴")).toBeTruthy();
  });

  it("набране число одразу стає доплатою, а вихід з поля її фіксує", () => {
    const view = props(0);
    render(<PlacementTiers {...view} />);
    const input = screen.getByLabelText("Доплата, ₴");
    fireEvent.change(input, { target: { value: "1 04" } });
    expect(view.onAmount).toHaveBeenLastCalledWith(104);
    fireEvent.blur(input);
    expect(view.onCommit).toHaveBeenLastCalledWith(104);
  });

  it("кнопки «−/+» міняють доплату на 1 ₴ і не опускають нижче мінімальної", () => {
    const view = props(104);
    render(<PlacementTiers {...view} />);
    fireEvent.click(screen.getByRole("button", { name: "Збільшити доплату на 1 ₴" }));
    expect(view.onCommit).toHaveBeenLastCalledWith(105);
    fireEvent.click(screen.getByRole("button", { name: "Зменшити доплату на 1 ₴" }));
    expect(view.onCommit).toHaveBeenLastCalledWith(103);
    cleanup();
    const atMin = props(100);
    render(<PlacementTiers {...atMin} />);
    expect((screen.getByRole("button", { name: "Зменшити доплату на 1 ₴" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("підпис «разом» дорівнює сплаченому плюс доплаті", () => {
    render(<PlacementTiers {...props(112)} />);
    expect(screen.getByText(/разом сплачено буде 212 ₴/)).toBeTruthy();
    expect(screen.getByText("+112 ₴")).toBeTruthy();
  });
});
