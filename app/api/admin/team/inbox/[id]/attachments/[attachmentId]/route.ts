import { problem } from "@/lib/api/problem";
import { findChatAttachment } from "@/lib/server/chat-repo";
import { route } from "@/lib/server/route";
import { getTeamThread } from "@/lib/server/team-chat-repo";
import { getBucket } from "@/lib/server/uploads";

export const GET = route<"admin", undefined, { id: string; attachmentId: string }>({ auth: "admin" }, async ({ params }) => {
  const thread = await getTeamThread(params.id);
  if (!thread) return problem(404, "Не знайдено");
  const row = await findChatAttachment(thread.conversation.id, params.attachmentId);
  if (!row?.messageId) return problem(404, "Не знайдено");
  const object = await getBucket().get(row.key);
  if (!object) return problem(404, "Не знайдено");
  return new Response(object.body, {
    headers: { "content-type": row.mime, "cache-control": "private, no-store", "x-content-type-options": "nosniff" },
  });
});
