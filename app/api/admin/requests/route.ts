// GET /api/admin/requests?before=&status=&q= — сторінка запитів для адмінки. Лише адміністратори.
import { isRequestFilter, parseAdminRequestsCursor } from "@/lib/admin/requests";
import { problem } from "@/lib/api/problem";
import { listAdminRequests } from "@/lib/server/admin-requests";
import { route } from "@/lib/server/route";

export const GET = route({ auth: "admin" }, async ({ request }) => {
  const params = new URL(request.url).searchParams;
  const raw = params.get("before");
  const before = raw === null ? null : parseAdminRequestsCursor(raw);
  if (raw !== null && !before) return problem(400, "Некоректний курсор");
  const status = params.get("status") ?? "all";
  if (!isRequestFilter(status)) return problem(400, "Невідомий фільтр");
  const page = await listAdminRequests({ before, filter: status, q: params.get("q") ?? "" });
  return Response.json(page, { headers: { "cache-control": "private, no-store" } });
});
