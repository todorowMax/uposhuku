import { MODERATOR_CASE_KINDS } from "@/lib/admin/moderator-message";
import { problem, readJson } from "@/lib/api/problem";
import { CHAT_TEXT_MAX, SUPPORT_MESSAGE_AUTHOR } from "@/lib/chat/types";
import { getAdmin } from "@/lib/server/admin";
import { sendModeratorMessage } from "@/lib/server/moderator-message-repo";
import { notifyLater } from "@/lib/server/notify";
import { rateLimited } from "@/lib/server/rate-limit";
import { pushUser } from "@/lib/server/realtime";
import { messageNotice } from "@/lib/telegram/notices";

type Context = { params: Promise<{ dealId: string; kind: string; caseId: string }> };
const requestIdPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

const send = async (request: Request, { params }: Context) => {
  const admin = await getAdmin();
  if (!admin) return problem(404, "Не знайдено");
  if (request.headers.get("origin") !== new URL(request.url).origin) return problem(403, "Заборонено");
  const limited = await rateLimited("adminCaseMessage", admin.id);
  if (limited) return limited;

  const path = await params;
  const kind = MODERATOR_CASE_KINDS.find((value) => value === path.kind);
  if (!kind || path.dealId.length > 128 || path.caseId.length > 128) return problem(404, "Не знайдено");
  const body = await readJson(request);
  const text = typeof body?.text === "string" ? body.text.trim() : "";
  const requestId = typeof body?.requestId === "string" ? body.requestId : "";
  const openedAt = kind === "stage" && typeof body?.openedAt === "string" ? body.openedAt : undefined;
  if (text.length > CHAT_TEXT_MAX) return problem(413, "Повідомлення задовге");
  if (!text || !requestIdPattern.test(requestId) || (kind === "stage" && (!openedAt || openedAt.length > 32))) {
    return problem(400, "Перевірте повідомлення та дані справи");
  }

  const result = await sendModeratorMessage({ dealId: path.dealId, kind, caseId: path.caseId, openedAt, text, requestId, moderatorUserId: admin.id });
  if (result.status === "unavailable") return problem(409, "Надіслати повідомлення не вдалося", "Оновіть сторінку та перевірте стан справи.");
  if (result.status === "sent") {
    for (const toUserId of result.recipients) {
      pushUser(toUserId, { t: "message", conversationId: result.conversationId });
      const notice = messageNotice({ conversationId: result.conversationId, toUserId, fromName: SUPPORT_MESSAGE_AUTHOR });
      notifyLater(toUserId, { ...notice, key: `support:${result.id}:${toUserId}` });
    }
  }
  return Response.json({ id: result.id }, { status: result.status === "sent" ? 201 : 200 });
};

export const POST = async (request: Request, context: Context) => {
  try {
    const response = await send(request, context);
    response.headers.set("cache-control", "private, no-store");
    return response;
  } catch {
    // Помилка драйвера може містити параметри SQL, зокрема текст або ідентифікатори.
    console.warn("moderator_message_failed");
    const response = problem(500, "Щось пішло не так", "Спробуйте ще раз трохи згодом.");
    response.headers.set("cache-control", "private, no-store");
    return response;
  }
};
