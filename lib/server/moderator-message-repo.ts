import type { ModeratorMessageTypes } from "@/lib/admin/moderator-message";
import { getDb } from "./db";

type MessageInput = ModeratorMessageTypes.Case & {
  moderatorUserId: string;
  requestId: string;
  text: string;
  now?: number;
};

type SentRow = { id: string; conversation_id: string };
type RetryRow = SentRow & {
  text: string;
  context_id: string;
  moderator_case_kind: string;
  moderator_case_id: string;
  moderator_case_opened_at: string | null;
};

const activeCase = {
  complaint: "exists (select 1 from deal_complaints where id = input.case_id and deal_id = d.id and status = 'open')",
  fee: "exists (select 1 from fee_disputes where id = input.case_id and deal_id = d.id and status = 'open')",
  stage: `exists (select 1 from json_each(d.data, '$.stages') as stage
    where json_extract(stage.value, '$.id') = input.case_id
      and json_extract(stage.value, '$.status') = 'disputed'
      and json_extract(stage.value, '$.disputedAt') = input.opened_at)`,
};

const writeMessage = (input: MessageInput) => {
  const db = getDb().$client;
  const id = `msg_${crypto.randomUUID()}`;
  // Актуальний кейс, точна пара розмови й активні акаунти перевіряються в тому самому записі.
  const insert = db.prepare(`
    with input(id, deal_id, case_kind, case_id, opened_at, actor, request_id, text, now_ms) as (values (?, ?, ?, ?, ?, ?, ?, ?, ?))
    insert into messages (
      id, conversation_id, "from", kind, text, context_id, moderator_case_kind,
      moderator_case_id, moderator_case_opened_at, moderator_user_id, moderator_request_id, created_at
    )
    select input.id, c.id, 'support', 'text', input.text, d.id, input.case_kind,
           input.case_id, input.opened_at, input.actor, input.request_id,
           max(input.now_ms, c.updated_at + 1, coalesce(c.customer_read_at, 0) + 1, coalesce(c.performer_read_at, 0) + 1)
    from input
    join deals as d on d.id = input.deal_id
    join conversations as c on c.customer_user_id = d.owner_user_id and c.performer_id = d.performer_id
      and d.performer_id = 'me-' || c.performer_user_id and c.customer_user_id <> c.performer_user_id
      and (json_extract(d.data, '$.conversationId') is null or json_extract(d.data, '$.conversationId') = c.id)
    join users as customer on customer.id = c.customer_user_id and customer.deleted_at is null
    join users as performer on performer.id = c.performer_user_id and performer.deleted_at is null
    join users as actor on actor.id = input.actor and actor.deleted_at is null
    where ${activeCase[input.kind]}
    on conflict do nothing
    returning id, conversation_id
  `).bind(
    id, input.dealId, input.kind, input.caseId, input.openedAt ?? null,
    input.moderatorUserId, input.requestId, input.text, input.now ?? Date.now(),
  );
  const touch = db.prepare(`
    update conversations
    set updated_at = max(updated_at, (select created_at from messages where id = ?))
    where id = (select conversation_id from messages where id = ?)
    returning customer_user_id, performer_user_id
  `).bind(id, id);
  return db.batch<SentRow | { customer_user_id: string; performer_user_id: string }>([insert, touch]);
};

const retryMessage = (input: MessageInput) => getDb().$client.prepare(`
  select id, conversation_id, text, context_id, moderator_case_kind, moderator_case_id, moderator_case_opened_at
  from messages where moderator_user_id = ? and moderator_request_id = ?
`).bind(input.moderatorUserId, input.requestId).first<RetryRow>();

export const sendModeratorMessage = async (input: MessageInput) => {
  const [written, touched] = await writeMessage(input);
  const row = written.results[0] as SentRow | undefined;
  const parties = touched.results[0] as { customer_user_id: string; performer_user_id: string } | undefined;
  if (row && parties) {
    return {
      status: "sent" as const, id: row.id, conversationId: row.conversation_id,
      recipients: [parties.customer_user_id, parties.performer_user_id],
    };
  }
  const retry = await retryMessage(input);
  if (!retry || retry.text !== input.text || retry.context_id !== input.dealId ||
    retry.moderator_case_kind !== input.kind || retry.moderator_case_id !== input.caseId ||
    retry.moderator_case_opened_at !== (input.openedAt ?? null)) {
    return { status: "unavailable" as const };
  }
  return { status: "replayed" as const, id: retry.id, conversationId: retry.conversation_id };
};
