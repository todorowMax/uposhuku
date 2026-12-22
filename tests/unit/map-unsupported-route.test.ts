import { describe, expect, it, vi } from "vitest";

const logServer = vi.fn();
vi.mock("@/lib/telemetry/log", () => ({ logServer }));
vi.mock("@/lib/server/rate-limit", () => ({ overLimit: async () => false }));

const post = async (body: string) => {
  const { POST } = await import("@/app/api/map/unsupported/route");
  return POST(new Request("https://x.test/api/map/unsupported", { method: "POST", body }));
};

describe("POST /api/map/unsupported", () => {
  it("пише одну info-подію з відомою причиною", async () => {
    const response = await post(JSON.stringify({ reason: "no-webgl2", email: "a@b.c" }));
    expect(response.status).toBe(204);
    expect(logServer).toHaveBeenCalledTimes(1);
    const call = logServer.mock.calls[0][0];
    expect(call).toMatchObject({ level: "info", event: "map_unsupported", userId: null, detail: { reason: "no-webgl2" } });
    expect(JSON.stringify(call.detail)).not.toContain("a@b.c");
  });

  it("невідома причина й не-JSON не ламають маршрут", async () => {
    logServer.mockClear();
    await post("not json");
    await post(JSON.stringify({ reason: "<script>" }));
    expect(logServer.mock.calls.map((c) => c[0].detail)).toEqual([{ reason: "unknown" }, { reason: "unknown" }]);
  });
});
