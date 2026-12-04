import { checkComment } from "@/lib/admin/decisions";
import { problem, readJson } from "@/lib/api/problem";
import { getAdmin } from "@/lib/server/admin";
import { checkSecondFactor } from "@/lib/server/admin-money";
import { listPlacementGrantHistory } from "@/lib/server/admin-placement-repo";
import { changePlacementGrant } from "@/lib/server/placement-grant-repo";
import type { PaidTier } from "@/lib/placement/pricing";
import { rateLimited } from "@/lib/server/rate-limit";
import { pushGlobal, pushUser } from "@/lib/server/realtime";
import { failure } from "@/lib/server/route";

type Context = { params: Promise<{ userId: string }> };
const headers = { "cache-control": "private, no-store" };

export const GET = async (request: Request, { params }: Context) => {
  try {
    if (!(await getAdmin())) return problem(404, "Не знайдено");
    const raw = new URL(request.url).searchParams.get("before");
    const before = raw === null ? null : Number(raw);
    if (before !== null && (!Number.isSafeInteger(before) || before < 1)) return problem(400, "Неправильний номер запису");
    return Response.json(await listPlacementGrantHistory((await params).userId, before), { headers });
  } catch (error) {
    return failure(error, request);
  }
};

export const POST = async (request: Request, { params }: Context) => {
  try {
    const admin = await getAdmin();
    if (!admin) return problem(404, "Не знайдено");
    const limited = await rateLimited("adminDecision", admin.id);
    if (limited) return limited;
    const body = await readJson(request);
    const tier = body?.tier;
    const expectedId = body?.expectedId;
    if (tier !== null && (typeof tier !== "number" || !Number.isInteger(tier) || tier < 2 || tier > 6)) return problem(400, "Оберіть рівень від 2 до 6");
    if (typeof expectedId !== "number" || !Number.isSafeInteger(expectedId) || expectedId < 0) return problem(400, "Неправильний номер запису");
    const checked = checkComment(body?.reason);
    if ("error" in checked) return problem(400, "Потрібна причина", checked.error);
    const factor = await checkSecondFactor({ adminId: admin.id, code: body?.totp });
    if (!factor.ok) return problem(factor.status, factor.title, factor.detail);

    const { userId } = await params;
    const outcome = await changePlacementGrant({ userId, actorUserId: admin.id, tier: tier as PaidTier | null, expectedId, reason: checked.comment });
    if (outcome.kind === "ineligible") return problem(409, "Ручне розміщення недоступне", "Перевірте, чи акаунт активний і чи немає обмежень.");
    if (outcome.kind === "incomplete") return problem(409, "Профіль не готовий до публікації", `Заповніть: ${outcome.missing.join(", ")}.`);
    if (outcome.kind === "conflict") return problem(409, "Розміщення змінилося", "Оновіть список і перевірте останній запис.");
    pushGlobal({ t: "map" });
    pushUser(userId, { t: "my-placement" });
    return Response.json({ saved: true }, { headers });
  } catch (error) {
    return failure(error, request);
  }
};
