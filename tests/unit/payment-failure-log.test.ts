import { expect, it, vi } from "vitest";
import { AuthError } from "@/lib/server/auth";
import { paymentFailureResponse } from "@/lib/server/payment-failure-log";
import { logServer } from "@/lib/telemetry/log";

vi.mock("@/lib/telemetry/log", () => ({ logServer: vi.fn() }));

it("платіжний виняток не передає до телеметрії текст або стек", async () => {
  const operation = { id: "deal_aea213cd", userId: "test-owner" };
  const error = new Error("test-provider-content including calldata and raw address");
  const response = paymentFailureResponse("escrow_resolution_failed", operation, error);
  expect(response.status).toBe(500);
  expect(await response.json()).toMatchObject({ title: "Щось пішло не так" });
  expect(logServer).toHaveBeenCalledExactlyOnceWith({
    level: "error", event: "escrow_resolution_failed", message: "Не вдалося виконати платіжну операцію", userId: "test-owner",
    detail: { operationId: "deal_aea213cd", status: 500, code: "unexpected" },
  });
});

it("помилка входу повертає попередній код і не створює платіжну подію", async () => {
  vi.mocked(logServer).mockClear();
  const response = paymentFailureResponse("wallet_payment_failed", { id: null, userId: null }, new AuthError(401, "Потрібен вхід", "Підтвердьте пошту."));
  expect(response.status).toBe(401);
  expect(await response.json()).toMatchObject({ title: "Потрібен вхід", detail: "Підтвердьте пошту." });
  expect(logServer).not.toHaveBeenCalled();
});
