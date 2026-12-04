import Link from "next/link";
import { notFound } from "next/navigation";
import { TeamChatLog } from "@/components/admin/team-chat/team-chat-log";
import { TeamRefreshButton } from "@/components/admin/team-chat/team-refresh-button";
import { TeamReplyForm } from "@/components/admin/team-chat/team-reply-form";
import { DELETED_NAME } from "@/lib/account/deletion";
import { encodeCursor, parseCursor } from "@/lib/chat/cursor";
import { requireAdminPage } from "@/lib/server/admin-page";
import { listMessagesPage } from "@/lib/server/chat-repo";
import { getTeamThread, listTeamMessageActors } from "@/lib/server/team-chat-repo";

interface TeamThreadPageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ before?: string | string[] }>;
}

export default async function TeamThreadPage({ params, searchParams }: TeamThreadPageProps) {
  await requireAdminPage();
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const thread = await getTeamThread(id);
  if (!thread) notFound();
  const before = parseCursor(typeof query.before === "string" ? query.before : null);
  const { messages, hasMore } = await listMessagesPage(id, { before });
  const actors = await listTeamMessageActors(id, messages.filter((message) => message.teamReply).map((message) => message.id));
  const profileName = thread.profileName || "Профіль команди";
  const customerName = thread.customerDeletedAt !== null ? DELETED_NAME : thread.customerName || "Замовник";
  const threadUrl = `/admin/team/inbox/${encodeURIComponent(id)}`;
  const oldest = messages[0];
  return (
    <>
      <Link href={`/admin/team/inbox?userId=${encodeURIComponent(thread.conversation.performerUserId ?? "")}`} className="adm-bar-link">До вхідних профілю</Link>
      <h1 className="adm-title">{profileName} · {customerName}</h1>
      <div className="my-4 flex flex-wrap items-center gap-2">
        {!before && <TeamRefreshButton />}
        {before && <Link href={threadUrl} className="adm-bar-link">До останніх повідомлень</Link>}
        {hasMore && oldest && <Link href={`${threadUrl}?before=${encodeURIComponent(encodeCursor(oldest))}`} className="adm-bar-link">Показати раніші повідомлення</Link>}
      </div>
      <TeamChatLog conversationId={id} messages={messages} actors={actors} customer={customerName} performer={profileName} />
      {thread.customerDeletedAt !== null && <p className="adm-muted">Замовник видалив акаунт.</p>}
      {!before && thread.customerDeletedAt === null && <TeamReplyForm conversationId={id} />}
    </>
  );
}
