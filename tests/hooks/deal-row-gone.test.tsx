import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DealRow } from "@/components/chat/inbox/parts/deal-row";
import type { Deal } from "@/lib/deals/types";
import type { OfferResponse } from "@/lib/requests/types";

afterEach(cleanup);

const props = { ready: true, deals: [], role: "customer" as const, response: undefined, panelOpen: false, onOpen: vi.fn(), openRef: null };

describe("DealRow: співрозмовник видалив акаунт", () => {
  it("замість «Оформити умови» текст без кнопки", () => {
    render(<DealRow {...props} gone />);
    expect(screen.queryByRole("button", { name: "Оформити умови" })).toBeNull();
    expect(screen.getByText(/співрозмовник видалив акаунт/)).toBeTruthy();
  });

  it("без видалення кнопка є й відкриває шар", () => {
    render(<DealRow {...props} />);
    expect(screen.getByRole("button", { name: "Оформити умови" })).toBeTruthy();
  });
});

describe("DealRow: є відгук виконавця", () => {
  const response = { id: "resp_1", price: 10000, days: 12 } as OfferResponse;

  it("показує його ціну й термін і кнопку «Зафіксувати умови»", () => {
    render(<DealRow {...props} response={response} />);
    expect(screen.getByText("Пропозиція виконавця")).toBeTruthy();
    expect(screen.getByText(/10\s000\s₴ · 12\sдн\./)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Зафіксувати умови" })).toBeTruthy();
  });

  it("без ціни пише, що вона договірна", () => {
    render(<DealRow {...props} response={{ ...response, price: null }} />);
    expect(screen.getByText(/Ціна договірна/)).toBeTruthy();
  });
});

describe("DealRow: вхід у деталі угоди", () => {
  const deal = { id: "deal_b28e", status: "proposed", method: "direct", stages: [{ id: "s1", title: "Робота", amount: 10000, days: 8, status: "pending" }] } as unknown as Deal;

  it("коли треба прийняти умови, кнопка кличе переглянути їх", () => {
    render(<DealRow {...{ ...props, role: "performer" as const }} deals={[deal]} />);
    expect(screen.getByRole("button", { name: "Переглянути" })).toBeTruthy();
  });

  it("без мого кроку кнопка «Деталі», а при відкритій панелі «Сховати»", () => {
    const { rerender } = render(<DealRow {...props} deals={[deal]} />);
    rerender(<DealRow {...props} deals={[{ ...deal, status: "declined" } as Deal]} />);
    expect(screen.getByRole("button", { name: "Деталі" })).toBeTruthy();
    rerender(<DealRow {...props} deals={[deal]} panelOpen />);
    expect(screen.getByRole("button", { name: "Сховати" })).toBeTruthy();
  });
});
