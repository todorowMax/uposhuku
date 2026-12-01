// Екран «Видалити акаунт» каже боржнику суму й що вона лишиться.

import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DeleteAccountScreen } from "@/components/account/delete-account-screen";
import { deleteScreenStore } from "@/lib/account/client";

const server = vi.fn();
const text = () => (document.body.textContent ?? "").replace(/\s/g, " ");
const status = (feeDebtKop: number) => async () => new Response(JSON.stringify({ blockers: [], needsCode: false, feeDebtKop }), { headers: { "content-type": "application/json" } });

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  vi.stubGlobal("fetch", server);
  deleteScreenStore.set(true);
});
afterEach(() => {
  cleanup();
  deleteScreenStore.set(false);
  vi.unstubAllGlobals();
});

describe("видалення акаунта з боргом", () => {
  it("показує суму, що лишиться, і обидва ключі", async () => {
    server.mockImplementation(status(12_300));
    render(<DeleteAccountScreen />);
    await waitFor(() => expect(text()).toContain("Борг комісії 123 ₴ лишиться"));
    expect(text()).toContain("з тією самою поштою або підтвердити в ньому той самий телефон");
  });

  it("без боргу про нього не згадує", async () => {
    server.mockImplementation(status(0));
    render(<DeleteAccountScreen />);
    await waitFor(() => expect(text()).toContain("Я розумію, що акаунт не можна відновити"));
    expect(text()).not.toContain("Борг комісії");
  });
});
