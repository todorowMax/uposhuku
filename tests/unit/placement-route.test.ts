import { afterEach, expect, it, vi } from "vitest";
import { POST } from "@/app/api/placement/route";

vi.mock("@/lib/server/auth", () => ({ getSessionUser: async () => ({ id: "placement-user" }) }));
vi.mock("@/lib/server/legal-gate", () => ({ legalGate: async () => null }));
vi.mock("@/lib/server/placement-invoice-repo", () => ({
  createPlacementInvoice: vi.fn(),
  newPlacementInvoiceId: () => "pin_test",
}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("передає абсолютний URL іконки розміщення в кошику Monobank", async () => {
  vi.stubEnv("SITE_URL", "https://dev.findlyfy.test/");
  vi.stubEnv("MONOBANK_TOKEN", "test-token");
  const fetchBank = vi.fn<(url: string, init: RequestInit) => Promise<Response>>()
    .mockResolvedValue(Response.json({ invoiceId: "inv-placement", pageUrl: "https://pay.example/placement" }));
  vi.stubGlobal("fetch", fetchBank);
  const request = new Request("https://other.example/api/placement", { method: "POST", body: JSON.stringify({ amount: 100 }) });

  expect((await POST(request)).status).toBe(201);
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
