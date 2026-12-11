// /api/feed/:id/response — відгук виконавця на запит.
// PUT — надіслати або змінити {price|null, days, message}; DELETE — відкликати.
// Відгукнутися можна на будь-який відкритий чужий запит; замовник бачить
// пропозицію одразу (подія offer у реальному часі).

import { rateLimited } from "@/lib/server/rate-limit";
import { problem, readJson } from "@/lib/api/problem";
import { getSessionUser } from "@/lib/server/auth";
import { canRespond, parseResponse, removeResponse } from "@/lib/feed/feed";
import { getProfile } from "@/lib/server/profile-repo";
import { pushGlobal, pushUser } from "@/lib/server/realtime";
import { requestBrief, requestOwner, saveResponseWithCreation } from "@/lib/server/request-repo";
import { EVENTS } from "@/lib/telemetry/events";
import { serverEvent } from "@/lib/telemetry/log";
import { notifyLater } from "@/lib/server/notify";
import { addSystemMessage } from "@/lib/server/chat-repo";
import { feeNewTalkGate } from "@/lib/server/fee-gate";
import { offerNotice } from "@/lib/telegram/notices";
import { isPhoneRequiredById } from "@/lib/server/phone-repo";
import { route } from "@/lib/server/route";

/** Замовник бачить відгук одразу, а всі — лічильник відгуків у стрічці. */
const notifyOffer = async (requestId: string, responseId?: string) => {
  pushUser((await requestOwner(requestId))?.userId, { t: "offer", requestId, ...(responseId ? { responseId } : {}) });
  pushGlobal({ t: "feed" });
};

const authorize = async (id: string) => {
  const user = await getSessionUser();
  if (!user) return { error: problem(401, "Потрібен вхід") };
  const profile = await getProfile(user.id);
  if (!profile?.published) return { error: problem(403, "Спершу опублікуйте профіль виконавця") };
  if (!(await canRespond(user.id, id))) return { error: problem(404, "Запит не знайдено", "Цей запит уже закрито, його немає або він ваш власний.") };
  return { user };
};

/** Перший відгук цьому замовнику відкриває нову розмову, тож боржник його не надсилає; де розмова вже є, відгук проходить. */
const newTalkGate = async (user: { id: string; email: string }, requestId: string): Promise<Response | null> => {
  const owner = await requestOwner(requestId);
  return owner ? feeNewTalkGate(user, { customerUserId: owner.userId, performerUserId: user.id }) : null;
};

export const PUT = route<"none", undefined, { id: string }>({}, async ({ request, params }) => {
  const { id } = params;
  const auth = await authorize(id);
  if (auth.error) return auth.error;
  const refused = (await rateLimited("responseCreate", auth.user.id)) ?? (await newTalkGate(auth.user, id));
  if (refused) return refused;
  const value = parseResponse(await readJson(request));
  if (typeof value === "string") return problem(400, "Відгук не надіслано", value);
  const { response, newResponseId } = await saveResponseWithCreation(auth.user.id, id, value);
  serverEvent(EVENTS.responseSent, { request_id: id, has_price: value.price !== null && value.price !== undefined }, auth.user.id, "/api/feed/response");
  serverEvent(EVENTS.offerReceived, { request_id: id }, (await requestOwner(id))?.userId ?? null, "/api/feed/response");
  await notifyOffer(id, newResponseId);
  // Замовнику в Telegram, якщо він не на сайті.
  const brief = await requestBrief(id);
  if (brief) {
    const phoneNeeded = await isPhoneRequiredById(brief.userId);
    notifyLater(brief.userId, offerNotice({ requestId: id, requestText: brief.text, price: value.price ?? null, days: value.days, phoneNeeded }));
    const title = brief.text.length > 40 ? `${brief.text.slice(0, 39).trimEnd()}…` : brief.text;
    const terms = [value.price ? `${value.price} ₴` : "ціна після обговорення", `${value.days} дн.`].join(", ");
    await addSystemMessage(brief.userId, auth.user.id, `Відгук на «${title}»: ${terms}`, id);
  }
  return Response.json({ response });
});

export const DELETE = route<"none", undefined, { id: string }>({}, async ({ params }) => {
  const { id } = params;
  const auth = await authorize(id);
  if (auth.error) return auth.error;
  await removeResponse(auth.user.id, id);
  await notifyOffer(id);
  return new Response(null, { status: 204 });
});
