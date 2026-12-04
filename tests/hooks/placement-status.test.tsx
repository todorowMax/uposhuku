import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { sessionStore } from "@/lib/auth/client";
import { OwnPlacementStatus } from "@/components/placement/parts/own-placement-status";
import { PendingPlacement } from "@/components/placement/parts/pending-placement";
import { PlacementCheckout } from "@/components/placement/parts/placement-checkout";
import { placementStore } from "@/lib/placement/client";
import { TIER_FLOOR } from "@/lib/placement/pricing";
import type { Placement } from "@/lib/placement/types";

vi.mock("@/components/placement/parts/placement-shell", () => ({
  PlacementShell: ({ title, footer, children }: { title: string; footer?: ReactNode; children: ReactNode }) => (
    <section><h2>{title}</h2>{children}{footer}</section>
  ),
}));

const placement: Placement = { total: 100, tier: 2, paidTier: 2, grantedTier: null, prices: TIER_FLOOR, payments: [] };

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  placementStore.set(null);
  sessionStore.set({ status: "loading" });
});

describe("стан розміщення", () => {
  it("у власному профілі показує чинний рівень і суму та відкриває підвищення", () => {
    placementStore.set(placement);
    const open = vi.fn();
    render(<OwnPlacementStatus published onOpen={open} />);
    expect(screen.getByText("Ви на карті · рівень 2 · Старт")).toBeTruthy();
    expect(screen.getByText("Зараз сплачено 100 ₴")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Підвищити рівень" }));
    expect(open).toHaveBeenCalledOnce();
  });

  it("під час перевірки рахунку зберігає чинне розміщення і не додає його суму до сплаченого", () => {
    const recheck = vi.fn();
    render(<PendingPlacement amount={3_000} published placement={placement} recheck={recheck} />);
    expect(screen.getByText("Ви на карті · рівень 2 · Старт")).toBeTruthy();
    expect(screen.getByText("Зараз сплачено 100 ₴")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toMatch(/Статус рахунку на 3\s000 ₴ ще уточнюється/);
    expect(screen.queryByText(/3\s100 ₴/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Перевірити статус" }));
    expect(recheck).toHaveBeenCalledOnce();
  });

  it("для створеного рахунку дає повторно перевірити статус або закрити неоплачений рахунок", async () => {
    sessionStore.set({ status: "user", user: { id: "local-user", email: "local@example.test", name: null, via: "email" } });
    const onClosed = vi.fn();
    const recheck = vi.fn();
    const fetch = vi.fn().mockResolvedValue(Response.json({ status: "expired", placement }));
    vi.stubGlobal("fetch", fetch);
    render(<PendingPlacement amount={100} placement={placement} recheck={recheck} openInvoice={{ id: "pin_case", onClosed }} />);
    expect(screen.getByRole("heading", { name: "Рахунок створено" })).toBeTruthy();
    expect(screen.getByRole("status").textContent).toContain("Оплату рахунку на 100 ₴ ще не підтверджено.");
    fireEvent.click(screen.getByRole("button", { name: "Перевірити статус" }));
    expect(recheck).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "Закрити неоплачений рахунок" }));
    await waitFor(() => expect(onClosed).toHaveBeenCalledWith({ status: "expired", placement }));
    expect(fetch).toHaveBeenCalledWith("/api/placement/invoices/pin_case", expect.objectContaining({ method: "POST" }));
  });

  it("на кроці доплати окремо показує 100 ₴, 3000 ₴ і підсумок 3100 ₴", () => {
    render(<PlacementCheckout total={100} amount={3_000} tierAfter={6} agreed={false} offerVersion="2026-12-02" offerChanged={false} processing={false} onAgree={vi.fn()} />);
    expect(screen.getByText("Зараз сплачено").nextElementSibling?.textContent).toBe("100 ₴");
    expect(screen.getByText("Доплата").nextElementSibling?.textContent).toMatch(/^3\s000 ₴$/);
    expect(screen.getByText("Після оплати").nextElementSibling?.textContent).toMatch(/^3\s100 ₴$/);
  });
});
