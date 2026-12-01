import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ call: vi.fn() }));
vi.mock("@/lib/deals/client", () => ({ callApi: api.call }));

import { forgetFees, useFeeStatus } from "@/lib/fees/client";

// Стан комісії для форм умов: поки /api/fees не відповів чи впав, це не «вимкнено».

const overview = (enabled: boolean) => ({ enabled, balanceKop: 0, dueAt: null, entries: [], pendingInvoice: null });

beforeEach(() => {
  api.call.mockReset();
  forgetFees();
});
afterEach(cleanup);

describe("useFeeStatus", () => {
  it.each([
    [true, "on"],
    [false, "off"],
  ])("спершу loading, після відповіді enabled=%s стає %s", async (enabled, expected) => {
    api.call.mockResolvedValue(overview(enabled));
    const hook = renderHook(() => useFeeStatus());
    expect(hook.result.current.status).toBe("loading");
    await waitFor(() => expect(hook.result.current.status).toBe(expected));
  });

  it("збій це error; retry знову питає й показує відповідь", async () => {
    api.call.mockRejectedValueOnce(new Error("offline"));
    const hook = renderHook(() => useFeeStatus());
    await waitFor(() => expect(hook.result.current.status).toBe("error"));
    api.call.mockResolvedValue(overview(true));
    act(() => hook.result.current.retry());
    expect(hook.result.current.status).toBe("loading");
    await waitFor(() => expect(hook.result.current.status).toBe("on"));
  });
});
