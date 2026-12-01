// POST /api/admin/placements/:userId/lift — дозволити людині знову публікуватися на карті. Профіль не публікується сам,
// оплачений рівень не повертається. Коду TOTP не потрібно: гроші не рухаються. Лише адміністратори, чужим 404.

import { problem } from "@/lib/api/problem";
import { getAdmin } from "@/lib/server/admin";
import { liftMapBlock } from "@/lib/server/map-removal-repo";
import { rateLimited } from "@/lib/server/rate-limit";
import { failure } from "@/lib/server/route";
import { logServer } from "@/lib/telemetry/log";

export const POST = async (request: Request, { params }: { params: Promise<{ userId: string }> }) => {
  try {
    const admin = await getAdmin();
    if (!admin) return problem(404, "Не знайдено");
    const limited = await rateLimited("adminDecision", admin.id);
    if (limited) return limited;
    const userId = (await params).userId;
    if (!(await liftMapBlock(userId, admin.email))) return problem(404, "Блоку немає");
    logServer({ level: "info", event: "map_block_lifted", message: "Блок публікації знято", detail: { userId, adminId: admin.id, adminEmail: admin.email } });
    return Response.json({ lifted: true }, { headers: { "cache-control": "private, no-store" } });
  } catch (error) {
    return failure(error, request);
  }
};
