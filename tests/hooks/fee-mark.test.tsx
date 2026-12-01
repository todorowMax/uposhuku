import { act, cleanup, fireEvent, render, screen as page, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DealScreen } from "@/components/deals/deal-screen/deal-screen";
import { FeeMarkControls } from "@/components/deals/deal-screen/parts/fee-mark-controls";
import type { DealScreenState } from "@/components/deals/deal-screen/use-deal-screen";
import { FeesScreen } from "@/components/fees/fees-screen";
import type { Deal, DealStage, FeeSide } from "@/lib/deals/types";
import { FEE_UNDO_MS } from "@/lib/fees/marks";

// Позначка оплати на екрані угоди: відлік скасування, кнопка спору, шторка підтвердження й стан спору.

const fees = vi.hoisted(() => ({ screen: null as unknown }));
vi.mock("@/components/fees/use-fees-screen", () => ({ useFeesScreen: () => fees.screen }));
vi.mock("@/components/fees/payment-modes-hint", () => ({ PaymentModesHint: () => null }));

const T0 = Date.parse("2026-11-20T10:00:00Z");
const AT = new Date(T0).toISOString();
const PERFORMER: FeeSide = "performer";

beforeEach(() => {
  vi.useFakeTimers({ now: T0 });
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const claimed: DealStage = { id: "d-s1", title: "Макет", amount: 1000, days: 5, status: "claimed", claimedAt: AT, paidMark: { by: "customer", at: AT } };
const dealOf = (stage: DealStage, fee: boolean): Deal => ({ id: "d", requestId: "r", responseId: "x", performer: { id: "me-p", name: "Юлія", avatarIndex: 0, specialty: "", fop: false }, method: "direct", status: "accepted", createdAt: AT, number: "#1", stages: [stage], ...(fee ? { fee: { rateBp: 500 } } : {}) });

const show = (role: FeeSide, stage: DealStage = claimed, fee = true) => {
  const screen = { busy: null, error: null, feeMark: vi.fn(async () => true), clearError: vi.fn() };
  const view = render(<FeeMarkControls deal={dealOf(stage, fee)} stage={stage} role={role} screen={screen as unknown as DealScreenState.Value} />);
  return { ...view, screen };
};
const button = (name: string) => page.queryByRole("button", { name });
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

describe("позначка оплати в угоді з комісією", () => {
  it("угода без комісії не отримує жодних кнопок", () => {
    expect(show("customer", claimed, false).container.innerHTML).toBe("");
  });

  it("той, хто позначив, бачить відлік без оголошень щосекунди; після строку скасування змінюється спором", async () => {
    show("customer");
    const timer = page.getByRole("timer");
    expect(timer.textContent).toBe("Можна ще 30:00");
    expect(timer.getAttribute("aria-live")).toBeNull();
    expect(button("Скасувати позначку")?.getAttribute("aria-describedby")).toBe(timer.id);
    expect(button("Я не платив(ла)")).toBeNull();
    await wait(61_000);
    expect(page.getByRole("timer").textContent).toBe("Можна ще 28:59");
    await wait(FEE_UNDO_MS);
    expect(page.queryByRole("timer")).toBeNull();
    expect(button("Скасувати позначку")).toBeNull();
    expect(button("Я не платив(ла)")).not.toBeNull();
  });

  it("позначка, що з'явилася вже на відкритому екрані, показує не більше за весь строк", async () => {
    const pending: DealStage = { id: "d-s1", title: "Макет", amount: 1000, days: 5, status: "pending" };
    const { rerender, screen } = show("customer", pending);
    await wait(5 * 60_000);
    const at = new Date(Date.now()).toISOString();
    const next: DealStage = { ...claimed, claimedAt: at, paidMark: { by: "customer", at } };
    const me: FeeSide = "customer";
    rerender(<FeeMarkControls deal={dealOf(next, true)} stage={next} role={me} screen={screen as unknown as DealScreenState.Value} />);
    expect(page.getByRole("timer").textContent).toBe("Можна ще 30:00");
    await wait(1000);
    expect(page.getByRole("timer").textContent).toBe("Можна ще 29:59");
  });

  it("друга сторона під час відліку бачить лише спір зі своєю назвою", () => {
    show("performer");
    expect(button("Скасувати позначку")).toBeNull();
    expect(button("Грошей не отримано")).not.toBeNull();
  });

  it("скасування йде через шторку підтвердження", async () => {
    const { screen } = show("customer");
    fireEvent.click(button("Скасувати позначку")!);
    expect(page.getByRole("dialog").textContent).toContain("Скасувати позначку?");
    expect(screen.feeMark).not.toHaveBeenCalled();
    await act(async () => void fireEvent.click(button("Так, скасувати")!));
    expect(screen.feeMark).toHaveBeenCalledWith({ action: "undo", stageId: "d-s1", reason: undefined });
  });

  it("спір вимагає пояснення", async () => {
    const { screen } = show("performer");
    fireEvent.click(button("Грошей не отримано")!);
    await act(async () => void fireEvent.click(button("Надіслати модератору")!));
    expect(page.getByRole("alert").textContent).toContain("Опишіть, що сталося");
    expect(screen.feeMark).not.toHaveBeenCalled();
    fireEvent.change(page.getByRole("textbox"), { target: { value: "  Гроші не надходили.  " } });
    await act(async () => void fireEvent.click(button("Надіслати модератору")!));
    expect(screen.feeMark).toHaveBeenCalledWith({ action: "dispute", stageId: "d-s1", reason: "Гроші не надходили." });
  });

  it("відкритий спір бачать обидві сторони, кнопок скасування й спору немає", () => {
    const disputed: DealStage = { ...claimed, feeDispute: { id: "f", by: "performer", status: "open", openedAt: AT } };
    show("customer", disputed);
    expect(page.getByRole("status").textContent).toBe("Друга сторона відкрила спір щодо цієї оплати. Його розгляне модератор. Комісія за етап на розгляді.");
    expect(page.queryByRole("button")).toBeNull();
    cleanup();
    show("performer", disputed);
    expect(page.getByRole("status").textContent).toBe("Ви відкрили спір щодо цієї оплати. Його розгляне модератор.");
  });
});

describe("екран угоди", () => {
  it("кнопка спору стоїть під етапом, а підтвердження йде на сервер і повертає нову угоду", async () => {
    const stage: DealStage = { ...claimed, status: "released", paidMark: { by: "customer", at: AT }, feeBookedAt: AT };
    const deal: Deal = { ...dealOf(stage, true), status: "completed" };
    const next: Deal = { ...deal, stages: [{ ...stage, feeDispute: { id: "f", by: "performer", status: "open", openedAt: AT } }] };
    const fetchMock = vi.fn(async () => Response.json({ deal: next }));
    vi.stubGlobal("fetch", fetchMock);
    const onChanged = vi.fn();
    render(<DealScreen deal={deal} role={PERFORMER} open onOpenChange={vi.fn()} onChanged={onChanged} />);
    const item = page.getByRole("list", { name: "Етапи угоди" });
    fireEvent.click(within(item).getByRole("button", { name: "Грошей не отримано" }));
    fireEvent.change(page.getByRole("textbox"), { target: { value: "Гроші не надходили." } });
    await act(async () => void fireEvent.click(button("Надіслати модератору")!));
    expect(fetchMock).toHaveBeenCalledWith("/api/deals/d/fee-mark", expect.objectContaining({ method: "POST", body: JSON.stringify({ action: "dispute", stageId: "d-s1", reason: "Гроші не надходили." }) }));
    expect(onChanged).toHaveBeenCalledWith(next);
  });
});

describe("«Комісія платформи» зі спірним нарахуванням", () => {
  it("підписує його «на розгляді» й каже, що сума не прострочена", () => {
    const entry = { id: "e", kind: "accrual", amountKop: 5000, createdAt: AT, dealId: "d", dealNumber: "#1", stageTitle: "Макет", baseKop: 100_000, rateBp: 500, note: null, disputed: true };
    fees.screen = { open: true, onOpenChange: vi.fn(), overview: { enabled: true, balanceKop: 5000, dueAt: null, entries: [entry], pendingInvoice: null }, debt: 5000, load: "ready", returned: null };
    render(<FeesScreen />);
    const text = (document.body.textContent ?? "").replace(/\s+/g, " ");
    expect(text).toContain("Нараховано · на розгляді");
    expect(text).toContain("З них на розгляді модератора 50 ₴: простроченою ця сума не вважається.");
  });
});
