import Link from "next/link";
import { notFound } from "next/navigation";
import { TeamRefreshButton } from "@/components/admin/team-chat/team-refresh-button";
import { DELETED_NAME } from "@/lib/account/deletion";
import { formatStamp } from "@/lib/admin/format";
import { requireAdminPage } from "@/lib/server/admin-page";
import { listTeamChatProfiles, listTeamThreads } from "@/lib/server/team-chat-repo";

const inboxUrl = (userId: string | null, page = 1) => {
  const query = new URLSearchParams();
  if (userId) query.set("userId", userId);
  if (page > 1) query.set("page", String(page));
  return query.size ? `/admin/team/inbox?${query}` : "/admin/team/inbox";
};

interface InboxPageProps {
  searchParams: Promise<{ userId?: string | string[]; page?: string | string[] }>;
}

export default async function TeamInboxPage({ searchParams }: InboxPageProps) {
  await requireAdminPage();
  const params = await searchParams;
  const userId = typeof params.userId === "string" ? params.userId : null;
  const rawPage = Number(params.page);
  const page = Number.isSafeInteger(rawPage) && rawPage > 0 && rawPage <= 100_000 ? rawPage : 1;
  const [profiles, inbox] = await Promise.all([listTeamChatProfiles(), listTeamThreads({ userId, page })]);
  if (userId && !profiles.some((profile) => profile.id === userId)) notFound();

  return (
    <>
      <h1 className="adm-title">Вхідні команди Findlyfy</h1>
      <nav className="flex flex-wrap gap-2" aria-label="Переписки за профілем">
        <Link href={inboxUrl(null)} className="adm-bar-link" aria-current={userId === null ? "page" : undefined}>Усі профілі</Link>
        {profiles.map((profile) => (
          <Link key={profile.id} href={inboxUrl(profile.id)} className="adm-bar-link" aria-current={userId === profile.id ? "page" : undefined}>
            {profile.name || "Профіль команди"}
          </Link>
        ))}
      </nav>
      <div className="my-4"><TeamRefreshButton /></div>
      {inbox.rows.length === 0 && <p className="adm-empty">Поки немає розмов.</p>}
      <ul className="adm-list">
        {inbox.rows.map(({ conversation, profileName, customerName, customerDeletedAt, lastSender }) => (
          <li key={conversation.id} className="adm-item">
            <div className="adm-item-head">
              <Link href={`/admin/team/inbox/${encodeURIComponent(conversation.id)}`} className="adm-item-title underline">
                {customerDeletedAt ? DELETED_NAME : customerName || "Замовник"}
              </Link>
              {lastSender === "customer" && !customerDeletedAt && <span className="deal-chip" data-tone="todo">Чекає відповіді</span>}
            </div>
            <p className="adm-item-meta">
              {profileName || "Профіль команди"} · <time dateTime={new Date(conversation.updatedAt).toISOString()}>{formatStamp(new Date(conversation.updatedAt).toISOString())}</time>
            </p>
          </li>
        ))}
      </ul>
      {(page > 1 || inbox.hasMore) && (
        <nav className="flex flex-wrap gap-2" aria-label="Сторінки вхідних">
          {page > 1 && <Link href={inboxUrl(userId, page - 1)} className="adm-bar-link">Попередня</Link>}
          {inbox.hasMore && <Link href={inboxUrl(userId, page + 1)} className="adm-bar-link">Наступна</Link>}
        </nav>
      )}
    </>
  );
}
