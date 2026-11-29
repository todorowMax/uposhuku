import Link from "next/link";
import type { Metadata } from "next";
import { LegalDetails, LegalPage } from "@/components/legal/legal-page";
import { CONTACT_EMAIL, OPERATOR, UPDATED } from "@/lib/legal/config";

export const metadata: Metadata = {
  title: "Контакти · Findlyfy",
  description: "Як зв'язатися з Findlyfy і хто юридично надає сервіс.",
  alternates: { canonical: "/contacts" },
};

// Нижня навігація документів залежить від режиму безпечної угоди (змінні воркера), тож сторінка не статична.
export const dynamic = "force-dynamic";

export default function ContactsPage() {
  return (
    <LegalPage title="Контакти" updated={UPDATED.contacts}>
      <p>
        Найшвидше нас можна дістати поштою. Пишіть про помилку, ідею, скаргу на профіль чи запит або про співпрацю. Відповідає сама команда, без call-центру.
        Скарги й запити на видалення акаунта ми розглядаємо протягом 14 календарних днів. Відповідаємо українською.
      </p>
      <section className="legal-section">
        <h2>Пошта</h2>
        <p>
          <a href={`mailto:${CONTACT_EMAIL}`} className="legal-link">
            {CONTACT_EMAIL}
          </a>
        </p>
      </section>
      <section className="legal-section">
        <h2>Хто надає сервіс</h2>
        <p><Link href="/pro-servis" className="legal-link">Як знайти виконавця або взяти задачу на Findlyfy</Link></p>
      </section>
      <LegalDetails
        rows={[
          ["Оператор", OPERATOR.entity],
          ["РНОКПП", OPERATOR.taxId],
          ["Адреса", OPERATOR.address],
        ]}
      />
    </LegalPage>
  );
}
