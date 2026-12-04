// POST /api/admin/placements/:userId/remove { reason, totp } — зняти людину з карти після рішення повернути гроші за розміщення:
// профіль неопублікований, оплачений рівень обнулено записом «повернення», публікація заборонена, поки модератор не зніме блок.
// Банківське повернення власник робить вручну поза застосунком. Це грошове рішення: потрібен код TOTP (ADMIN_TOTP_SECRET).
// Повторний запит блок і запис не дублює (відповідь 409). Лише адміністратори, чужим 404.

import { problem, readJson } from "@/lib/api/problem";
import { checkComment } from "@/lib/admin/decisions";
import { getAdmin } from "@/lib/server/admin";
import { checkSecondFactor } from "@/lib/server/admin-money";
import { removeFromMap } from "@/lib/server/map-removal-repo";
import { rateLimited } from "@/lib/server/rate-limit";
import { pushGlobal, pushUser } from "@/lib/server/realtime";
import { failure } from "@/lib/server/route";
import { logServer } from "@/lib/telemetry/log";

export const POST = async (request: Request, { params }: { params: Promise<{ userId: string }> }) => {
  try {
    const admin = await getAdmin();
    if (!admin) return problem(404, "Не знайдено");
    const limited = await rateLimited("adminDecision", admin.id);
    if (limited) return limited;
    const body = await readJson(request);
    const checked = checkComment(body?.reason);
    if ("error" in checked) return problem(400, "Потрібна причина", checked.error);
    const factor = await checkSecondFactor({ adminId: admin.id, code: body?.totp });
    if (!factor.ok) return problem(factor.status, factor.title, factor.detail);
    const userId = (await params).userId;
    const outcome = await removeFromMap({ userId, reason: checked.comment, adminUserId: admin.id, adminEmail: admin.email });
    if (outcome.kind === "missing") return problem(404, "Не знайдено");
    if (outcome.kind === "already") return problem(409, "Уже знято", "Цю людину вже знято з карти, повторно нічого не записано.");
    logServer({ level: "info", event: "map_removed", message: "Людину знято з карти", detail: { userId, adminId: admin.id, adminEmail: admin.email, refunded: outcome.refunded, reason: checked.comment } });
    pushGlobal({ t: "map" });
    pushUser(userId, { t: "my-placement" });
    return Response.json({ refunded: outcome.refunded }, { headers: { "cache-control": "private, no-store" } });
  } catch (error) {
    return failure(error, request);
  }
};
