import { getAdmin, getAdminIdentity } from "@/lib/server/admin";
import { beginFactorEnrollment, confirmFactorEnrollment, factorStatus, verifyAdminFactor } from "@/lib/server/admin-factor";
import { problem, readJson } from "@/lib/api/problem";

const headers = { "cache-control": "no-store, private" };
const sameOrigin = (request: Request) => request.headers.get("origin") === new URL(request.url).origin && request.headers.get("content-type")?.startsWith("application/json");
export const GET = async () => {
  const identity = await getAdminIdentity();
  if (!identity) return problem(404, "Не знайдено");
  return Response.json({ ...(await factorStatus(identity)), verified: Boolean(await getAdmin()) }, { headers });
};
export const POST = async (request: Request) => {
  if (!sameOrigin(request)) return problem(403, "Запит відхилено");
  const identity = await getAdminIdentity();
  if (!identity) return problem(404, "Не знайдено");
  const body = await readJson(request);
  try {
    if (body?.action === "verify") {
      await verifyAdminFactor(identity, body.code);
      return Response.json({ ok: true }, { headers });
    }
    if (body?.action === "begin") {
      const status = await factorStatus(identity);
      if ((status.active || status.legacy) && !(await getAdmin())) return problem(403, "Потрібне підтвердження входу");
      const secret = await beginFactorEnrollment(identity, body.code);
      return Response.json({ secret }, { headers });
    }
    if (body?.action === "confirm") {
      const result = await confirmFactorEnrollment(identity, body.code);
      return Response.json({ ok: true, ...result }, { headers });
    }
    return problem(400, "Невідома дія");
  } catch {
    // Не логувати запити, коди, секрети або пов'язані з ними помилки.
    return problem(400, "Не вдалося підтвердити", "Перевірте код або повторіть спробу пізніше.");
  }
};
