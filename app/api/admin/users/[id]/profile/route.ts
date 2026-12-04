// PATCH /api/admin/users/:id/profile {action: "hide", reason} | {action: "unhide"} — сховати профіль із карти чи повернути.
// Без грошових наслідків (на відміну від зняття з повернення коштів у «Розміщенні»). Лише адміністратори.
import { z } from "zod";
import { HIDE_REASON_MAX } from "@/lib/admin/requests";
import { problem } from "@/lib/api/problem";
import { hideProfile, liftMapBlock } from "@/lib/server/map-removal-repo";
import { pushGlobal, pushUser } from "@/lib/server/realtime";
import { route } from "@/lib/server/route";
import { logServer } from "@/lib/telemetry/log";

const body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("hide"), reason: z.string().trim().min(3, "Вкажіть причину").max(HIDE_REASON_MAX) }),
  z.object({ action: z.literal("unhide") }),
]);

export const PATCH = route({ auth: "admin", rate: "adminDecision", body }, async ({ user, body: input, params }: { user: { id: string; email: string }; body: z.infer<typeof body>; params: { id: string } }) => {
  if (input.action === "hide") {
    const result = await hideProfile({ userId: params.id, reason: input.reason, adminUserId: user.id, adminEmail: user.email });
    if (result === "missing") return problem(404, "Користувача не знайдено");
    if (result === "already") return problem(409, "Профіль уже прихований");
  } else if (!(await liftMapBlock(params.id, user.email))) {
    return problem(409, "Профіль не прихований");
  }
  logServer({ level: "info", event: "profile_moderated", message: input.action === "hide" ? "Профіль приховано" : "Профіль повернуто", detail: { userId: params.id, action: input.action, adminId: user.id } });
  pushGlobal({ t: "map" });
  pushUser(params.id, { t: "my-placement" });
  return Response.json({ ok: true }, { headers: { "cache-control": "private, no-store" } });
});
