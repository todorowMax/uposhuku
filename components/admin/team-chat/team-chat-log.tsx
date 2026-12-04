import { SUPPORT_MESSAGE_AUTHOR } from "@/lib/chat/types";
import { formatStamp } from "@/lib/admin/format";
import type { ChatMessageDto } from "@/lib/chat/types";

export namespace TeamChatLogTypes {
  export interface Props {
    conversationId: string;
    messages: ChatMessageDto[];
    actors: Map<string, string>;
    customer: string;
    performer: string;
  }
}

export const TeamChatLog = ({ conversationId, messages, actors, customer, performer }: TeamChatLogTypes.Props) => {
  if (!messages.length) return <p className="adm-muted">У розмові немає повідомлень.</p>;
  return (
    <div role="log" aria-label="Переписка">
      <ol className="adm-msgs">
        {messages.map((message) => message.kind === "system" ? (
          <li key={message.id} className="adm-sys">
            <span>{message.text}</span>
            <time dateTime={message.at}>{formatStamp(message.at)}</time>
          </li>
        ) : (
          <li key={message.id} className="adm-msg" data-from={message.from}>
            <p className="adm-msg-who">
              {message.teamReply ? "Команда Findlyfy" : message.from === "support" ? SUPPORT_MESSAGE_AUTHOR : message.from === "customer" ? customer : performer}
              <time dateTime={message.at}>{formatStamp(message.at)}</time>
            </p>
            {actors.has(message.id) && <p className="adm-item-meta break-all">ID оператора: {actors.get(message.id)}</p>}
            {message.text && <p className="adm-msg-text">{message.text}</p>}
            {message.attachments?.map((attachment, index) => (
              <a key={attachment.id} className="adm-bar-link" href={`/api/admin/team/inbox/${encodeURIComponent(conversationId)}/attachments/${encodeURIComponent(attachment.id)}`} target="_blank" rel="noreferrer">
                Відкрити фото {index + 1}
              </a>
            ))}
          </li>
        ))}
      </ol>
    </div>
  );
};
