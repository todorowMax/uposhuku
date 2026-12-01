// lib/server/fee-announce.ts
//
// Що бачать сторони, коли позначку оплати скасовано чи щодо комісії є спір: службовий рядок у розмові пари, сповіщення
// другій стороні й сигнал оновити угоду. Причину спору й ім'я модератора сюди не пишемо.

import type { Deal, FeeSide } from "@/lib/deals/types";
import { performerUserId } from "@/lib/deals/parties";
import { dealNotice } from "@/lib/telegram/notices";
import { addSystemMessage } from "./chat-repo";
import { notifyLater } from "./notify";
import { pushUser } from "./realtime";

export namespace FeeAnnounceTypes {
  export type Input = {
    deal: Deal;
    ownerUserId: string;
    /** Рядок у стрічці розмови. */
    line: string;
    /** Ключ тексту в DEAL_TEXTS. */
    action: string;
    /** Відрізняє повторну подію того самого виду, щоб диспетчер не злив їх в одну. */
    event: string;
    /** Кому слати сповіщення. */
    to: readonly FeeSide[];
  };
}

export const announceFeeEvent = async (input: FeeAnnounceTypes.Input): Promise<void> => {
  const { deal, ownerUserId, line, action, event, to } = input;
  const performer = performerUserId(deal.performer.id);
  if (performer) await addSystemMessage(ownerUserId, performer, line, deal.id);
  const notice = dealNotice({ dealId: deal.id, action, conversationId: deal.conversationId });
  const parties: [FeeSide, string | null][] = [
    ["customer", ownerUserId],
    ["performer", performer],
  ];
  for (const [side, userId] of parties) {
    if (!userId) continue;
    if (notice && to.includes(side)) notifyLater(userId, { ...notice, key: `${notice.key}:${event}:${userId}` });
    pushUser(userId, { t: "deal", requestId: deal.requestId });
  }
};
