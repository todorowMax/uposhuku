import Link from "next/link";
import { formatDay, formatStamp } from "@/lib/admin/format";
import { adminUserHref } from "@/lib/admin/users";
import type { getAdminUserActivity } from "@/lib/server/admin-user-activity";

export namespace AdminUserActivityTypes {
  export type Props = { activity: Awaited<ReturnType<typeof getAdminUserActivity>>; userId: string; older: boolean };
}

const groups = [
  { key: "complaints", label: "Скарга", path: "/admin/complaints" },
  { key: "disputes", label: "Спір щодо угоди", path: "/admin/disputes" },
  { key: "feeCases", label: "Спір щодо комісії", path: "/admin/fee-disputes" },
] as const;

export const AdminUserActivity = ({ activity, userId, older }: AdminUserActivityTypes.Props) => {
  const href = adminUserHref(userId);
  const cases = groups.flatMap(({ key, label, path }) => activity[key].map((item) => ({
    ...item, label, href: `${path}/${encodeURIComponent(item.id)}`,
  }))).sort((a, b) => b.at - a.at);
  return (
    <>
      <section id="adm-user-chats" className="adm-card">
        <h2 className="adm-h2">Розмови · {new Intl.NumberFormat("uk-UA").format(activity.chatCount)}</h2>
        {!activity.chats.length && <p className="adm-muted">На цій сторінці розмов немає.</p>}
        <ul className="adm-list">
          {activity.chats.map((chat) => {
            const startedAt = new Date(chat.createdAt).toISOString();
            const updatedAt = new Date(chat.updatedAt).toISOString();
            return (
              <li key={chat.id} className="adm-item">
                <span className="adm-item-title">{chat.asCustomer ? "Замовник" : "Виконавець"}</span>
                <span className="adm-item-meta">
                  Початок: <time dateTime={startedAt}>{formatStamp(startedAt)}</time> · остання активність: <time dateTime={updatedAt}>{formatStamp(updatedAt)}</time>
                </span>
                {chat.caseHref && (
                  <Link prefetch={false} href={`${chat.caseHref}#adm-chat`} className="adm-bar-link justify-self-start">
                    Відкрити розмову в матеріалах справи
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
        {(older || activity.next) && (
          <nav aria-label="Сторінки розмов" className="mt-3 flex flex-wrap gap-3">
            {older && <Link prefetch={false} className="adm-bar-link" href={`${href}#adm-user-chats`}>Найновіші розмови</Link>}
            {activity.next && (
              <Link prefetch={false} className="adm-bar-link" href={`${href}?before=${encodeURIComponent(activity.next)}#adm-user-chats`}>
                Старіші розмови
              </Link>
            )}
          </nav>
        )}
      </section>
      <section className="adm-card">
        <h2 className="adm-h2">Останні скарги та спори</h2>
        {!cases.length && <p className="adm-muted">Скарг та спорів немає.</p>}
        <ul className="adm-list">
          {cases.map((item) => (
            <li key={item.href}>
              <Link prefetch={false} href={item.href} className="adm-item">
                <span className="adm-item-title">{item.label}</span>
                <time className="adm-item-meta" dateTime={new Date(item.at).toISOString()}>{formatDay(new Date(item.at).toISOString())}</time>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
};
