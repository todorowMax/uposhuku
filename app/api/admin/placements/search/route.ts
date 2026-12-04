import { problem, readJson } from "@/lib/api/problem";
import { getAdmin } from "@/lib/server/admin";
import { searchPlacementPeople } from "@/lib/server/admin-placement-repo";
import { failure } from "@/lib/server/route";

export const POST = async (request: Request) => {
  try {
    if (!(await getAdmin())) return problem(404, "Не знайдено");
    const body = await readJson(request);
    const query = typeof body?.query === "string" ? body.query.trim() : "";
    if (query.length < 2 || query.length > 254) return problem(400, "Уточніть пошук", "Введіть від 2 до 254 символів.");
    return Response.json(await searchPlacementPeople(query), { headers: { "cache-control": "private, no-store" } });
  } catch (error) {
    return failure(error, request);
  }
};
