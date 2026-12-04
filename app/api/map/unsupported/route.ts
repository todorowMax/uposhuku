// POST /api/map/unsupported — браузер без WebGL2 (або карта не ініціалізувалась).
// Публічний маршрут: пише в журнал одну безособову info-подію з коротким кодом причини.

import { clientIp } from "@/lib/server/route";
import { overLimit } from "@/lib/server/rate-limit";
import { logServer } from "@/lib/telemetry/log";

const REASONS = new Set(["no-webgl2", "init-failed"]);

export const POST = async (request: Request) => {
  if (!(await overLimit("mapUnsupported", clientIp(request)))) {
    let reason = "unknown";
    try {
      const body = (await request.json()) as { reason?: unknown };
      if (typeof body.reason === "string" && REASONS.has(body.reason)) reason = body.reason;
    } catch {
      // Не JSON: пишемо без причини.
    }
    logServer({ level: "info", event: "map_unsupported", message: "Карта недоступна: браузер без WebGL2", detail: { reason }, request });
  }
  return new Response(null, { status: 204 });
};
