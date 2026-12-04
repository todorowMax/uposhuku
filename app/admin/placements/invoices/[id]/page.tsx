import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PlacementRecoveryForm } from "@/components/admin/placement-recovery-form";
import { formatMoney, formatStamp } from "@/lib/admin/format";
import { adminUserHref } from "@/lib/admin/users";
import { requireAdminPage } from "@/lib/server/admin-page";
import { isPlacementReserveId } from "@/lib/server/placement-invoice-recovery";
import { readPlacementInvoiceRecovery } from "@/lib/server/placement-invoice-recovery-repo";

export const metadata: Metadata = { title: "Звірка рахунку · Findlyfy" };

const STATUS: Record<string, string> = {
  creating: "Рахунок ще не підтверджено",
  created: "Очікує оплати",
  processing: "В обробці",
  hold: "Кошти заблоковано",
  success: "Оплату підтверджено",
  failure: "Оплату відхилено",
  expired: "Строк оплати сплив",
  reversed: "Кошти повернено",
};

const PlacementInvoicePage = async ({ params }: { params: Promise<{ id: string }> }) => {
  await requireAdminPage();
  const { id } = await params;
  if (!isPlacementReserveId(id)) notFound();
  const recovery = await readPlacementInvoiceRecovery(id);
  if (!recovery) notFound();
  const { invoice, audit } = recovery;
  const pending = invoice.status === "creating" && invoice.invoiceId === "pending:" + invoice.id;
  return (
    <>
      <Link href="/admin/placements" className="adm-bar-link">До розміщень</Link>
      <h1 className="adm-title">Звірка рахунку</h1>
      <section className="adm-card">
        <h2 className="adm-h2">Рахунок {invoice.id}</h2>
        <dl>
          <dt>Акаунт</dt><dd><Link href={adminUserHref(invoice.userId)} prefetch={false} className="adm-bar-link">Картка користувача</Link></dd>
          <dt>Сума</dt><dd>{formatMoney(invoice.amount)}</dd>
          <dt>Створено</dt><dd>{formatStamp(new Date(invoice.createdAt).toISOString())}</dd>
          <dt>Статус</dt><dd>{STATUS[invoice.status] ?? "Потребує звірки"}</dd>
          {audit && <><dt>Прив’язано вручну</dt><dd>{formatStamp(new Date(audit.checkedAt).toISOString())}</dd></>}
        </dl>
      </section>
      {(pending || audit) && (
        <section className="adm-card">
          <h2 className="adm-h2">Перевірка в Monobank</h2>
          {pending && <p className="adm-muted mb-3">Знайдіть рахунок у кабінеті Monobank за кодом {invoice.id}. Введіть номер знайденого рахунку.</p>}
          <PlacementRecoveryForm invoiceId={invoice.id} linked={Boolean(audit)} />
        </section>
      )}
    </>
  );
};

export default PlacementInvoicePage;
