import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AdminUsersList } from "@/components/admin/users/admin-users-list";
import { formatMoney } from "@/lib/admin/format";
import { getAdmin } from "@/lib/server/admin";
import { getAdminStats } from "@/lib/server/admin-stats";
import { listAdminUsers } from "@/lib/server/admin-users";

export const metadata: Metadata = { title: "Статистика · Findlyfy" };

const count = new Intl.NumberFormat("uk-UA");

const AdminStatsPage = async () => {
  if (!(await getAdmin())) notFound();
  const [{ accounts, published, placements, fees, team, teamChats }, initialPage] = await Promise.all([getAdminStats(), listAdminUsers(null)]);
  return (
    <>
      <h1 className="adm-title">Статистика Findlyfy</h1>
      <section className="adm-card">
        <h2 className="adm-h2">Користувачі та профілі</h2>
        <dl>
          <dt>Акаунти зараз</dt><dd>{count.format(accounts.total)}</dd>
          <dt>Реєстрації за останні 30 днів серед чинних акаунтів</dt><dd>{count.format(accounts.recent)}</dd>
          <dt>Опубліковані профілі зараз</dt><dd>{count.format(published.total)}</dd>
        </dl>
      </section>
      <section className="adm-card">
        <h2 className="adm-h2">Оплати за весь час</h2>
        <dl>
          <dt>Зараховані оплати за розміщення</dt><dd>{count.format(placements.total)} · {formatMoney(placements.uah)}</dd>
          <dt>Сплачені рахунки за комісію</dt><dd>{count.format(fees.total)} · {formatMoney(fees.kop / 100)}</dd>
        </dl>
      </section>
      <section className="adm-card">
        <h2 className="adm-h2">Оплати за останні 30 днів</h2>
        <dl>
          <dt>Зараховані оплати за розміщення</dt><dd>{count.format(placements.recent)} · {formatMoney(placements.recentUah)}</dd>
          <dt>Сплачені рахунки за комісію</dt><dd>{count.format(fees.recent)} · {formatMoney(fees.recentKop / 100)}</dd>
        </dl>
        <p className="adm-muted">Оплати за розміщення враховують зарахування Monobank. Ручні повернення окремо не віднімаються.</p>
      </section>
      <section className="adm-card">
        <h2 className="adm-h2">Профілі команди</h2>
        <dl>
          <dt>Створені профілі</dt><dd>{count.format(team.total)}</dd>
          <dt>Опубліковані профілі зараз</dt><dd>{count.format(team.published)}</dd>
          <dt>Діалоги за весь час</dt><dd>{count.format(teamChats.total)}</dd>
        </dl>
      </section>
      <section className="adm-card">
        <h2 className="adm-h2">Акаунти користувачів</h2>
        <AdminUsersList initialPage={initialPage} />
      </section>
    </>
  );
};

export default AdminStatsPage;
