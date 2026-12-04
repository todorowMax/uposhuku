import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AdminUserActivity } from "@/components/admin/users/admin-user-activity";
import { AdminUserMetrics } from "@/components/admin/users/admin-user-metrics";
import { formatDay, formatStamp } from "@/lib/admin/format";
import { adminUserName, parseAdminUsersCursor } from "@/lib/admin/users";
import { requireAdminPage } from "@/lib/server/admin-page";
import { getAdminUserActivity } from "@/lib/server/admin-user-activity";
import { getAdminUser, getAdminUserMetrics } from "@/lib/server/admin-users";

export const metadata: Metadata = { title: "Акаунт користувача · Findlyfy" };

const AdminUserPage = async ({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ before?: string | string[] }> }) => {
  await requireAdminPage();
  const [{ id }, { before: raw }] = await Promise.all([params, searchParams]);
  const before = typeof raw === "string" ? parseAdminUsersCursor(raw) : null;
  if (raw !== undefined && !before) notFound();
  const user = await getAdminUser(id);
  if (!user) notFound();

  const back = <Link prefetch={false} href="/admin/stats" className="legal-back">До статистики</Link>;
  if (user.deletedAt !== null) {
    return (
      <>
        {back}
        <h1 className="adm-title">Видалений акаунт</h1>
        <p className="adm-muted">Видалено {formatDay(new Date(user.deletedAt).toISOString())}.</p>
      </>
    );
  }
  const [metrics, activity] = await Promise.all([getAdminUserMetrics(id), getAdminUserActivity(id, before)]);
  return (
    <>
      {back}
      <h1 className="adm-title break-words">{adminUserName(user.profileName || user.name)}</h1>
      <section className="adm-card">
        <h2 className="adm-h2">Акаунт</h2>
        <dl>
          <dt>Пошта</dt><dd className="break-words">{user.email}</dd>
          <dt>Реєстрація</dt><dd>{formatDay(new Date(user.createdAt).toISOString())}</dd>
          <dt>Останній вхід</dt><dd>{user.lastLoginAt ? formatStamp(new Date(user.lastLoginAt).toISOString()) : "Немає даних"}</dd>
          <dt>Профіль</dt><dd>{user.published ? "Опубліковано" : "Не опубліковано"}</dd>
          {user.managed && <><dt>Тип акаунта</dt><dd>Профіль команди</dd></>}
        </dl>
      </section>
      <AdminUserMetrics metrics={metrics} />
      <AdminUserActivity activity={activity} userId={id} older={Boolean(before)} />
    </>
  );
};

export default AdminUserPage;
