import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ loadFees: vi.fn(), startFeePayment: vi.fn(), checkFeeInvoice: vi.fn() }));
vi.mock("@/lib/fees/client", async () => {
  const { createStore } = await import("@/lib/store");
  const feesStore = createStore<unknown>(null);
  const loadFees = async () => {
    const overview = await api.loadFees();
    feesStore.set(overview);
    return overview;
  };
  return { feesStore, feesOpenStore: createStore(true), loadFees, refreshFees: async () => void (await loadFees()), startFeePayment: api.startFeePayment, checkFeeInvoice: api.checkFeeInvoice };
});

import { FeesScreen } from "@/components/fees/fees-screen";
import { feesReturnStore } from "@/components/fees/use-fees-return";
import { ApiError } from "@/lib/auth/client";
import { feesStore } from "@/lib/fees/client";

const NBSP_RE = /\s/g;
const base = { enabled: true, balanceKop: 110_000, dueAt: "2027-01-14T21:59:59.999Z", entries: [], pendingInvoice: null };
const pending = { ...base, pendingInvoice: { id: "fin_1", amountKop: 110_000 } };

const payButton = () => screen.queryByRole("button", { name: /^Сплатити/ });
const checkButton = () => screen.queryByRole("button", { name: "Перевірити статус" });
const statusText = () => screen.getAllByRole("status").map((node) => node.textContent ?? "").join(" ").replace(NBSP_RE, " ");

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  api.loadFees.mockReset();
  api.startFeePayment.mockReset();
  api.checkFeeInvoice.mockReset();
  feesStore.set(null);
  feesReturnStore.set(null);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("«Комісія платформи»: оплата в обробці", () => {
  it("після відкриття показує суму й «Перевірити статус», а «Сплатити» ховає", async () => {
    api.loadFees.mockResolvedValue(pending);
    render(<FeesScreen />);
    await waitFor(() => expect(checkButton()).not.toBeNull());
    expect(statusText()).toContain("Банк ще не підтвердив оплату 1 100 ₴");
    expect(statusText()).toContain("перш ніж платити повторно");
    expect(payButton()).toBeNull();
  });

  it("без рахунку в обробці (зокрема лише created) «Сплатити» доступна", async () => {
    api.loadFees.mockResolvedValue(base);
    render(<FeesScreen />);
    await waitFor(() => expect(payButton()).not.toBeNull());
    expect(checkButton()).toBeNull();
  });

  it("«Перевірити статус» звіряє той самий рахунок і після success показує оплату", async () => {
    api.loadFees.mockResolvedValueOnce(pending).mockResolvedValue({ ...base, balanceKop: 0, dueAt: null });
    api.checkFeeInvoice.mockResolvedValue({ status: "success", balanceKop: 0 });
    render(<FeesScreen />);
    await waitFor(() => expect(checkButton()).not.toBeNull());
    fireEvent.click(checkButton() as HTMLElement);
    await waitFor(() => expect(statusText()).toContain("Оплату отримано"));
    expect(api.checkFeeInvoice).toHaveBeenCalledWith("fin_1");
    expect(checkButton()).toBeNull();
    expect(api.startFeePayment).not.toHaveBeenCalled();
  });

  it("після відмови банку знову дає сплатити", async () => {
    api.loadFees.mockResolvedValueOnce(pending).mockResolvedValue(base);
    api.checkFeeInvoice.mockResolvedValue({ status: "failure", balanceKop: 110_000 });
    render(<FeesScreen />);
    await waitFor(() => expect(checkButton()).not.toBeNull());
    fireEvent.click(checkButton() as HTMLElement);
    await waitFor(() => expect(payButton()).not.toBeNull());
    expect(statusText()).toContain("Оплата не пройшла");
  });

  it("поки перевіряє, кнопка вимкнена; помилка перевірки видна, «Сплатити» не зʼявляється", async () => {
    api.loadFees.mockResolvedValue(pending);
    let fail: (reason: Error) => void = () => {};
    api.checkFeeInvoice.mockReturnValue(new Promise((_, reject) => (fail = reject)));
    render(<FeesScreen />);
    await waitFor(() => expect(checkButton()).not.toBeNull());
    fireEvent.click(checkButton() as HTMLElement);
    expect((checkButton() as HTMLButtonElement).disabled).toBe(true);
    await act(async () => fail(new Error("500")));
    expect(screen.getByRole("alert").textContent).toContain("Не вдалося перевірити оплату");
    expect((checkButton() as HTMLButtonElement).disabled).toBe(false);
    expect(payButton()).toBeNull();
  });

  it("поки триває перевірка після повернення з банку, «Сплатити» немає", async () => {
    api.loadFees.mockResolvedValue(base);
    feesReturnStore.set("checking");
    render(<FeesScreen />);
    await waitFor(() => expect(screen.queryByText("Сплатити можна будь-коли.", { exact: false })).not.toBeNull());
    expect(payButton()).toBeNull();
    act(() => feesReturnStore.set("failed"));
    expect(payButton()).not.toBeNull();
  });

  it("сервер відмовив, бо оплата вже в обробці: екран перечитує рахунок і прибирає «Сплатити»", async () => {
    api.loadFees.mockResolvedValueOnce(base).mockResolvedValue(pending);
    api.startFeePayment.mockRejectedValue(new Error("Банк ще не підтвердив попередню оплату."));
    render(<FeesScreen />);
    await waitFor(() => expect(payButton()).not.toBeNull());
    fireEvent.click(payButton() as HTMLElement);
    await waitFor(() => expect(checkButton()).not.toBeNull());
    expect(payButton()).toBeNull();
  });

  it.each([
    ["борг лишився", base, true],
    ["борг погашено", { ...base, balanceKop: 0, dueAt: null }, false],
  ])("попередню оплату вже зараховано (%s): екран перечитує рахунок і показує успішну оплату", async (_name, fresh, payable) => {
    api.loadFees.mockResolvedValueOnce(base).mockResolvedValue(fresh);
    api.startFeePayment.mockRejectedValue(new ApiError("Попередню оплату зараховано.", "fee_already_paid"));
    render(<FeesScreen />);
    await waitFor(() => expect(payButton()).not.toBeNull());
    fireEvent.click(payButton() as HTMLElement);
    await waitFor(() => expect(statusText()).toContain("Оплату отримано"));
    expect(api.loadFees).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(payButton() !== null).toBe(payable);
    if (payable) expect((payButton() as HTMLButtonElement).disabled).toBe(false);
  });

  it("сервер відмовив, бо боргу вже немає: екран перечитує рахунок і прибирає «Сплатити»", async () => {
    api.loadFees.mockResolvedValueOnce(base).mockResolvedValue({ ...base, balanceKop: 0, dueAt: null });
    api.startFeePayment.mockRejectedValue(new ApiError("Боргу немає: платити нічого."));
    render(<FeesScreen />);
    await waitFor(() => expect(payButton()).not.toBeNull());
    fireEvent.click(payButton() as HTMLElement);
    await waitFor(() => expect(payButton()).toBeNull());
    expect(api.loadFees).toHaveBeenCalledTimes(2);
    expect(statusText()).not.toContain("Оплату отримано");
  });

  it("повернення зі сторінки банку кнопкою «назад» (bfcache) перечитує рахунок", async () => {
    api.loadFees.mockResolvedValueOnce(base).mockResolvedValue(pending);
    api.startFeePayment.mockReturnValue(new Promise(() => {}));
    render(<FeesScreen />);
    await waitFor(() => expect(payButton()).not.toBeNull());
    fireEvent.click(payButton() as HTMLElement);
    const event = new Event("pageshow");
    Object.defineProperty(event, "persisted", { value: true });
    act(() => {
      window.dispatchEvent(event);
    });
    await waitFor(() => expect(checkButton()).not.toBeNull());
    expect(payButton()).toBeNull();
  });
});

describe("«Комісія платформи»: переплата", () => {
  it("баланс нижче нуля показано як зачет у наступні нарахування, платити нічого", async () => {
    api.loadFees.mockResolvedValue({ ...base, balanceKop: -50_000, dueAt: null });
    render(<FeesScreen />);
    await waitFor(() => expect((document.body.textContent ?? "").replace(NBSP_RE, " ")).toContain("Переплата 500 ₴, зарахуємо в наступні нарахування"));
    expect(payButton()).toBeNull();
  });

  it("без переплати рядка немає", async () => {
    api.loadFees.mockResolvedValue(base);
    render(<FeesScreen />);
    await waitFor(() => expect(payButton()).not.toBeNull());
    expect(document.body.textContent).not.toContain("Переплата");
  });
});
