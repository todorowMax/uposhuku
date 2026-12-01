// Відмова `fee_overdue` в браузері: розбір помилок відкриває одну шторку «Сплатіть … щоб продовжити», вона веде на
// «Комісія платформи», а сам «Комісія платформи» каже, що обмежено.

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { FeeDueSheet } from "@/components/fees/fee-due-sheet";
import { FeesScreen } from "@/components/fees/fees-screen";
import { problemError } from "@/lib/auth/client";
import { openConversation } from "@/lib/chat/client";
import { feesOpenStore, feesStore } from "@/lib/fees/client";
import { feeSheetStore, isFeeRefusal } from "@/lib/fees/gate";

const NBSP_RE = /\s/g;
const overview = { enabled: true, balanceKop: 12_000, dueAt: "2026-07-14T20:59:59.999Z", entries: [], pendingInvoice: null, restriction: { overdueKop: 5000 } };
const text = () => (document.body.textContent ?? "").replace(NBSP_RE, " ");
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const server = vi.fn();

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  vi.stubGlobal("fetch", server);
  server.mockReset();
  server.mockImplementation(async () => json(overview));
  feesStore.set(null);
  feesOpenStore.set(false);
  feeSheetStore.set(null);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("відмова через борг комісії", () => {
  it("код fee_overdue відкриває шторку; інші відмови, зокрема борг другої сторони, її не відкривають", () => {
    problemError({ detail: "інше", code: "phone_required" });
    problemError({ detail: "друга сторона", code: "fee_overdue_counterparty" });
    expect(feeSheetStore.get()).toBeNull();
    expect(problemError({ detail: "Сплатіть 50 ₴, щоб продовжити.", code: "fee_overdue" }).message).toBe("Сплатіть 50 ₴, щоб продовжити.");
    expect(feeSheetStore.get()).toEqual({ open: true });
  });

  it("відмова нової розмови теж відкриває шторку; інший 409 лишається кодом статусу", async () => {
    server.mockImplementation(async () => json({ code: "fee_overdue", detail: "Сплатіть 50 ₴, щоб продовжити." }, 409));
    const refused = await openConversation("me-x").catch((error: unknown) => error);
    expect(isFeeRefusal(refused)).toBe(true);
    expect(feeSheetStore.get()).toEqual({ open: true });
    feeSheetStore.set(null);
    server.mockImplementation(async () => json({ detail: "Акаунт видалено" }, 409));
    const other = await openConversation("me-x").catch((error: Error) => error.message);
    expect(other).toBe("409");
    expect(feeSheetStore.get()).toBeNull();
  });

  it("шторка називає прострочену суму й увесь борг, кнопка закриває її та відкриває «Комісія платформи»", async () => {
    feeSheetStore.set({ open: true });
    render(<FeeDueSheet />);
    await waitFor(() => expect(text()).toContain("Сплатіть 50 ₴, щоб продовжити"));
    expect(text()).toContain("Увесь борг: 120 ₴.");
    fireEvent.click(screen.getByRole("button", { name: "Відкрити «Комісія платформи»" }));
    expect(feeSheetStore.get()).toEqual({ open: false });
    await waitFor(() => expect(feesOpenStore.get()).toBe(true));
  });

  it("«Комісія платформи» показує, що обмежено, лише коли обмеження є", async () => {
    feesOpenStore.set(true);
    render(<FeesScreen />);
    await waitFor(() => expect(text()).toContain("Прострочено 50 ₴"));
    expect(text()).toContain("не можна публікувати й відновлювати запити");
    cleanup();
    feesStore.set(null);
    server.mockImplementation(async () => json({ ...overview, restriction: null }));
    render(<FeesScreen />);
    await waitFor(() => expect(text()).toContain("До сплати"));
    expect(text()).not.toContain("Прострочено");
  });
});
