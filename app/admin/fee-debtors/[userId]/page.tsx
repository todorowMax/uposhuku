// /admin/fee-debtors/:userId: борг людини з комісії за фактом, журнал і ручне коригування з кодом другого фактора.

import Link from "next/link";
import { notFound } from "next/navigation";
import { FeeAdjustForm } from "@/components/admin/fee-adjust-form";
import { ArrowLeft } from "@/components/icons";
import { formatKop } from "@/lib/deals/price";
import { dueText, entryDateText, entryTitle, kindLabel, signedKop } from "@/lib/fees/view";
import { requireAdminPage } from "@/lib/server/admin-page";
import { feeDebtOf } from "@/lib/server/fee-debtors";
import { feeAccount } from "@/lib/server/fee-repo";

export default async function FeeDebtorPage({ params }: { params: Promise<{ userId: string }> }) {
  await requireAdminPage();
  const { userId } = await params;
  const { entries } = await feeAccount(userId);
  if (entries.length === 0) notFound();
  const debt = await feeDebtOf(userId);
  return (
    <>
      <Link href="/admin?tab=fees" className="legal-back">
        <ArrowLeft className="size-4" /> Комісія
      </Link>
      <header className="adm-head">
        <h1 className="adm-title">Борг комісії</h1>
        <div className="adm-chips">
          <span className="adm-num">{userId}</span>
          <span className="deal-chip">Борг {formatKop(Math.max(0, debt.balanceKop))}</span>
          <span className="deal-chip" data-tone={debt.overdueKop > 0 ? "late" : undefined}>
            {debt.overdueKop > 0 ? `Прострочено ${formatKop(debt.overdueKop)}` : "Без прострочення"}
          </span>
          {debt.dueAt && <span className="deal-chip">Строк {dueText(debt.dueAt)}</span>}
        </div>
      </header>
      <div className="grid gap-3.5">
        <section className="adm-card" aria-labelledby="adm-journal">
          <h2 id="adm-journal" className="adm-h2">
            Журнал
          </h2>
          <ul className="grid gap-2">
            {entries.map((entry) => (
              <li key={entry.id} className="adm-log-head">
                <b className="tabular-nums">{signedKop(entry.amountKop)}</b> · {kindLabel(entry.kind)} · {entryTitle(entry)} · {entryDateText(entry.createdAt)}
                {entry.disputed ? " · на розгляді" : ""}
              </li>
            ))}
          </ul>
        </section>
        <section className="adm-card" aria-labelledby="adm-adjust">
          <h2 id="adm-adjust" className="adm-h2">
            Коригування
          </h2>
          <FeeAdjustForm userId={userId} />
        </section>
      </div>
    </>
  );
}
