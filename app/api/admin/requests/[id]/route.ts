// PATCH /api/admin/requests/:id {action: "hide", reason} | {action: "unhide"} — сховати чи повернути запит. Лише адміністратори.
import { z } from "zod";
import { HIDE_REASON_MAX } from "@/lib/admin/requests";
import { problem } from "@/lib/api/problem";
import { hideRequest, unhideRequest } from "@/lib/server/admin-requests";
import { route } from "@/lib/server/route";
import { logServer } from "@/lib/telemetry/log";

const body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("hide"), reason: z.string().trim().min(3, "Вкажіть причину").max(HIDE_REASON_MAX) }),
  z.object({ action: z.literal("unhide") }),
]);

export const PATCH = route({ auth: "admin", rate: "adminDecision", body }, async ({ user, body: input, params }: { user: { id: string; email: string }; body: z.infer<typeof body>; params: { id: string } }) => {
  const result = input.action === "hide" ? await hideRequest({ id: params.id, adminEmail: user.email, reason: input.reason }) : await unhideRequest(params.id);
  if (result === "not_found") return problem(404, "Запит не знайдено");
  if (result === "already" || result === "not_hidden") return problem(409, input.action === "hide" ? "Запит уже прихований" : "Запит не прихований");
  logServer({ level: "info", event: "request_moderated", message: input.action === "hide" ? "Запит приховано" : "Запит повернуто", detail: { requestId: params.id, action: input.action, adminId: user.id } });
  return Response.json({ ok: true });
});
