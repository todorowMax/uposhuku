// GET /api/me/permissions — що людині можна зараз: рішення по кожній дії (`allowed`, `reason`) і стан телефона.
// Клієнт лише показує підказки наперед; кожну дію сервер усе одно перевіряє сам (lib/server/permissions.ts).

import { permissionsFor } from "@/lib/server/permissions";
import { route } from "@/lib/server/route";

export const GET = route({ auth: "user" }, async ({ user }) => Response.json(await permissionsFor(user), { headers: { "cache-control": "no-store" } }));
