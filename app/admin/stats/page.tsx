import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { formatStamp } from "@/lib/admin/format";
import { getAdmin } from "@/lib/server/admin";
import { getAdminStats } from "@/lib/server/admin-stats";

export const metadata: Metadata = { title: "Статистика · Findlyfy" };

const MONEY = new Intl.NumberFormat("uk-UA", { style: "currency", currency: "UAH" });

const AdminStatsPage = async () => {
  if (!(await getAdmin())) notFound();
  const { accounts, published, placements, fees, team, teamChats, recentUsers } = await getAdminStats();
  return (
    <>
      <h1 className="adm-title">Статистика Findlyfy</h1>
      <section className="adm-card">
        <h2 className="adm-h2">Користувачі та публікації</h2>
        <dl>
          <dt>Акаунти</dt><dd>{accounts.total}</dd>
          <dt>Реєстрації за 30 днів</dt><dd>{accounts.recent}</dd>
          <dt>Опубліковані профілі зараз</dt><dd>{published.total}</dd>
        </dl>
      </section>
      <section className="adm-card">
        <h2 className="adm-h2">Оплати за 30 днів</h2>
        <dl>
          <dt>Зараховані оплати за розміщення</dt><dd>{placements.total} · {MONEY.format(placements.uah)}</dd>
          <dt>Сплачені рахунки за комісію</dt><dd>{fees.total} · {MONEY.format(fees.kop / 100)}</dd>
        </dl>
        <p className="adm-muted">Сума за розміщення враховує чинні зарахування Monobank. Ручні повернення окремо не віднімаються.</p>
      </section>
      <section className="adm-card">
        <h2 className="adm-h2">Останні реєстрації</h2>
        {recentUsers.length === 0 && <p className="adm-muted">За 30 днів нових акаунтів немає.</p>}
        <ul className="adm-list">
          {recentUsers.map((user) => {
            const registeredAt = new Date(user.registeredAt).toISOString();
            return (
              <li key={user.id} className="adm-item">
                <p className="adm-item-title">{user.name || "Користувач без імені"}</p>
                <p className="adm-item-meta">
                  <time dateTime={registeredAt}>{formatStamp(registeredAt)}</time> · {user.published ? "Профіль опубліковано" : "Профіль не опубліковано"} · розміщення: {MONEY.format(user.placementUah)}
                </p>
              </li>
            );
          })}
        </ul>
      </section>
      <section className="adm-card">
        <h2 className="adm-h2">Профілі команди</h2>
        <dl>
          <dt>Створені профілі</dt><dd>{team.total}</dd>
          <dt>Опубліковані профілі зараз</dt><dd>{team.published}</dd>
          <dt>Діалоги за весь час</dt><dd>{teamChats.total}</dd>
        </dl>
      </section>
    </>
  );
};

export default AdminStatsPage;
