import { afterEach, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/placement/route";
import { LEGAL_VERSIONS } from "@/lib/legal/config";
import { createPlacementInvoice } from "@/lib/server/placement-invoice-repo";

vi.mock("@/lib/server/auth", () => ({ getSessionUser: async () => ({ id: "placement-user" }) }));
vi.mock("@/lib/server/legal-gate", () => ({ legalGate: async () => null }));
vi.mock("@/lib/server/placement-invoice-repo", () => ({
  createPlacementInvoice: vi.fn(),
  getPendingPlacementInvoice: async () => null,
  newPlacementInvoiceId: () => "pin_test",
}));
vi.mock("@/lib/server/placement-repo", () => ({ getPlacement: async () => ({ total: 0 }) }));

const request = (offerVersion: unknown) =>
  new Request("https://other.example/api/placement", { method: "POST", body: JSON.stringify({ amount: 100, offerVersion }) });

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("повертає чинну версію оферти разом з даними розміщення", async () => {
  const response = await GET();
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(await response.json()).toEqual({ placement: { total: 0 }, pendingInvoice: null, offerVersion: LEGAL_VERSIONS.offer });
});

it.each([
  [undefined, 400, "placement_offer_required"],
  [null, 400, "placement_offer_required"],
  [true, 400, "placement_offer_required"],
  ["", 400, "placement_offer_required"],
  ["2026-02-31", 400, "placement_offer_required"],
  ["2026-11-01", 409, "placement_offer_changed"],
])("відхиляє версію %s до звернення в банк", async (version, status, code) => {
  vi.stubEnv("MONOBANK_TOKEN", "test-token");
  const fetchBank = vi.fn().mockResolvedValue(Response.json({ invoiceId: "inv-placement", pageUrl: "https://pay.example/placement" }));
  vi.stubGlobal("fetch", fetchBank);

  const response = await POST(request(version));
  expect(response.status).toBe(status);
  expect(await response.json()).toMatchObject({ code });
  expect(fetchBank).not.toHaveBeenCalled();
  expect(createPlacementInvoice).not.toHaveBeenCalled();
});

it("передає абсолютний URL іконки розміщення в кошику Monobank", async () => {
  vi.stubEnv("SITE_URL", "https://dev.findlyfy.test/");
  vi.stubEnv("MONOBANK_TOKEN", "test-token");
  const acceptedAt = 1_796_201_000_000;
  const now = vi.spyOn(Date, "now").mockReturnValue(acceptedAt);
  const fetchBank = vi.fn<(url: string, init: RequestInit) => Promise<Response>>().mockImplementation(async () => {
    now.mockReturnValue(acceptedAt + 1_000);
    return Response.json({ invoiceId: "inv-placement", pageUrl: "https://pay.example/placement" });
  });
  vi.stubGlobal("fetch", fetchBank);

  expect((await POST(request(LEGAL_VERSIONS.offer))).status).toBe(201);
  expect(createPlacementInvoice).toHaveBeenCalledWith({
    id: "pin_test", userId: "placement-user", amount: 100, invoiceId: "inv-placement",
    offerVersion: LEGAL_VERSIONS.offer, offerAcceptedAt: acceptedAt,
  });
  const [, init] = fetchBank.mock.calls[0];
  expect(JSON.parse(String(init.body))).toMatchObject({
    amount: 10_000,
    merchantPaymInfo: {
      basketOrder: [{
        name: "Розміщення на карті Findlyfy, 100 ₴", qty: 1, sum: 10_000, code: "placement",
        icon: "https://dev.findlyfy.test/monobank/placement.png",
      }],
    },
  });
});
