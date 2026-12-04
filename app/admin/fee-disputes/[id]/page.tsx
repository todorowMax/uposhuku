// /admin/fee-disputes/:id: спір щодо комісії за фактом. Хто й чому не згоден, хронологія угоди, сторони, переписка
// й рішення з кодом другого фактора.

import Link from "next/link";
import { notFound } from "next/navigation";
import { ModeratorMessageForm } from "@/components/admin/moderator-message-form";
import { ChatLog } from "@/components/admin/chat-log";
import { DealTimelineView } from "@/components/admin/deal-timeline-view";
import { DealSummary, PartyCard } from "@/components/admin/dispute-blocks";
import { FeeDecisionForm } from "@/components/admin/fee-decision-form";
import { ArrowLeft } from "@/components/icons";
import { DEAL_STATE, formatMoney, formatStamp, METHOD_LABEL } from "@/lib/admin/format";
import { FEE_DECISION_LABEL } from "@/lib/admin/types";
import { formatKop } from "@/lib/deals/price";
import { requireAdminPage } from "@/lib/server/admin-page";
import { feeDisputeView, getDisputeCard } from "@/lib/server/admin-repo";
import { getFeeDispute } from "@/lib/server/fee-dispute-repo";

const SIDE = { customer: "Замовник («Я не платив(ла)»)", performer: "Виконавець («Грошей не отримано»)" } as const;

export default async function FeeDisputePage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminPage();
  const stored = await getFeeDispute((await params).id);
  const card = stored ? await getDisputeCard(stored.dealId) : null;
  if (!stored || !card) notFound();
  const { deal } = card;
  const dispute = await feeDisputeView(stored, deal);
  return (
    <>
      <Link href="/admin?tab=fees" className="legal-back">
        <ArrowLeft className="size-4" /> Усі спори щодо комісії
      </Link>
      <header className="adm-head">
        <h1 className="adm-title">Спір щодо комісії: {card.title}</h1>
        <div className="adm-chips">
          <span className="adm-num">{deal.number}</span>
          <span className="deal-chip">{METHOD_LABEL[deal.method]}</span>
          <span className="deal-chip">{DEAL_STATE[deal.status]}</span>
          <span className="deal-chip" data-tone={dispute.status === "open" ? "todo" : "done"}>
            {dispute.status === "open" ? "Відкритий" : FEE_DECISION_LABEL[dispute.status]}
          </span>
        </div>
      </header>
      <div className="grid gap-3.5">
        <section className="adm-card" aria-labelledby="adm-dispute">
          <h2 id="adm-dispute" className="adm-h2">
            Спір
          </h2>
          <p className="adm-log-head">
            <b>{SIDE[dispute.side]}</b> · етап «{dispute.stageTitle}», {formatMoney(dispute.stageAmount)} · {formatStamp(dispute.createdAt)}
          </p>
          <p className="adm-log-text">{dispute.reason}</p>
          <p className="adm-muted mt-2">{dispute.bookedKop === null ? "Комісію за цей етап ще не записано." : `Записана комісія: ${formatKop(dispute.bookedKop)}.`}</p>
          <div className="mt-4">
            <DealSummary deal={deal} now={Date.parse(dispute.createdAt)} />
          </div>
        </section>
        <section className="adm-card" aria-labelledby="adm-timeline">
          <h2 id="adm-timeline" className="adm-h2">
            Хронологія
          </h2>
          <DealTimelineView timeline={card.timeline} />
        </section>
        <section className="adm-card" aria-labelledby="adm-parties">
          <h2 id="adm-parties" className="adm-h2">
            Сторони
          </h2>
          <div className="adm-parties">
            <PartyCard label="Замовник" party={card.customer} />
            <PartyCard label="Виконавець" party={card.performer} />
          </div>
        </section>
        <section className="adm-card" aria-labelledby="adm-chat">
          <h2 id="adm-chat" className="adm-h2">
            Переписка
          </h2>
          <ChatLog dealId={deal.id} messages={card.messages} customer={card.customer.name} performer={card.performer.name} hasConversation={Boolean(card.conversationId)} />
          {dispute.status === "open" && card.conversationId && <ModeratorMessageForm target={{ dealId: deal.id, kind: "fee", caseId: stored.id }} />}
        </section>
        <section id="decision" className="adm-card" aria-labelledby="adm-decision">
          <h2 id="adm-decision" className="adm-h2">
            Рішення
          </h2>
          {dispute.status === "open" ? (
            <FeeDecisionForm disputeId={dispute.id} />
          ) : (
            <p className="adm-muted">
              {FEE_DECISION_LABEL[dispute.status]}. {formatStamp(dispute.decidedAt)}, {dispute.decidedByEmail}: {dispute.decideComment}
            </p>
          )}
        </section>
      </div>
    </>
  );
}
