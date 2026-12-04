import { parseAdminUsersCursor } from "@/lib/admin/users";
import { problem } from "@/lib/api/problem";
import { getAdmin } from "@/lib/server/admin";
import { listAdminUsers } from "@/lib/server/admin-users";

const NO_STORE = { "cache-control": "private, no-store" };

const privateProblem = (status: number, title: string) => {
  const response = problem(status, title);
  response.headers.set("cache-control", NO_STORE["cache-control"]);
  return response;
};

export const GET = async (request: Request) => {
  try {
    if (!(await getAdmin())) return privateProblem(404, "Не знайдено");
    const raw = new URL(request.url).searchParams.get("before");
    const before = raw === null ? null : parseAdminUsersCursor(raw);
    if (raw !== null && !before) return privateProblem(400, "Некоректний курсор");
    return Response.json(await listAdminUsers(before), { headers: NO_STORE });
  } catch {
    return privateProblem(500, "Не вдалося завантажити користувачів");
  }
};
