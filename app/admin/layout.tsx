// Адмінка: оболонка. Сторінки під /admin бачать лише адміністратори (ADMIN_EMAILS);
// всім іншим 404, ніби шляху немає. Кожна сторінка перевіряє доступ ще й сама.

import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getAdmin, getAdminIdentity, isAdminOwner } from "@/lib/server/admin";

export const metadata: Metadata = {
  title: "Модерація · Findlyfy",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const admin = await getAdmin();
  if (!admin) {
    if (await getAdminIdentity()) redirect("/admin-verify");
    notFound();
  }
  return (
    <div className="adm-page">
      <header className="adm-bar flex-wrap">
        <Link href="/admin" className="adm-brand">
          Findlyfy <span>Модерація</span>
        </Link>
        <nav className="adm-bar-side flex-wrap" aria-label="Модерація">
          <span className="adm-who" title={admin.email}>
            {admin.email}
          </span>
          {isAdminOwner(admin) && <Link href="/admin/access" className="adm-bar-link">Адміністратори</Link>}
          <Link href="/admin/security" className="adm-bar-link">Моя безпека</Link>
          <Link href="/admin/team" className="adm-bar-link">
            Профілі команди
          </Link>
          <Link href="/admin/team/inbox" className="adm-bar-link">
            Чати команди
          </Link>
          <Link href="/admin/stats" className="adm-bar-link">
            Статистика
          </Link>
          <Link href="/admin/requests" className="adm-bar-link">
            Запити
          </Link>
          <Link href="/admin/analytics" className="adm-bar-link">
            Аналітика
          </Link>
          <Link href="/admin/payouts" className="adm-bar-link">
            Виплати
          </Link>
          <Link href="/admin/placements" className="adm-bar-link">
            Розміщення
          </Link>
          <Link href="/admin/deletions" className="adm-bar-link">
            Видалення
          </Link>
          <Link href="/admin/features" className="adm-bar-link">
            Функції
          </Link>
          <Link href="/admin/errors" className="adm-bar-link">
            Помилки
          </Link>
          <Link href="/" className="adm-bar-link">
            На карту
          </Link>
        </nav>
      </header>
      <main className="adm-main">{children}</main>
    </div>
  );
}
