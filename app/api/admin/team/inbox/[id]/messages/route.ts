import { problem, readJson } from "@/lib/api/problem";
import { CHAT_TEXT_MAX } from "@/lib/chat/types";
import { addMessage, OTHER_SIDE_GONE } from "@/lib/server/chat-repo";
import { notifyLater } from "@/lib/server/notify";
import { pushUser } from "@/lib/server/realtime";
import { route } from "@/lib/server/route";
import { getTeamThread } from "@/lib/server/team-chat-repo";
import { messageNotice } from "@/lib/telegram/notices";

export const POST = route<"admin", undefined, { id: string }>({ auth: "admin", rate: "message" }, async ({ request, user, params }) => {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return problem(403, "Заборонено");
  const body = await readJson(request);
  const text = typeof body?.text === "string" ? body.text.trim() : "";
  if (!text) return problem(400, "Порожнє повідомлення");
  if (text.length > CHAT_TEXT_MAX) return problem(413, "Повідомлення задовге");
  const thread = await getTeamThread(params.id);
  if (!thread) return problem(404, "Розмову не знайдено");
  if (thread.customerDeletedAt !== null) return problem(409, "Акаунт видалено", OTHER_SIDE_GONE);

  const { conversation } = thread;
  const message = await addMessage(conversation.id, "performer", text, { teamActorUserId: user.id });
  const event = { t: "message", conversationId: conversation.id } as const;
  pushUser(conversation.customerUserId, event);
  pushUser(conversation.performerUserId, event);
  notifyLater(conversation.customerUserId, messageNotice({ conversationId: conversation.id, toUserId: conversation.customerUserId, fromName: "Команда Findlyfy" }));
  return Response.json({ message }, { status: 201, headers: { "cache-control": "private, no-store" } });
});
