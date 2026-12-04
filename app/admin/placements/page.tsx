import { notFound, redirect } from "next/navigation";
import { PlacementRecoveryList } from "@/components/admin/placement-recovery-list";
import { PlacementPeople } from "@/components/admin/placement-people";
import { getAdmin } from "@/lib/server/admin";
import { listPlacementPeople } from "@/lib/server/admin-placement-repo";
import { isPlacementReserveId } from "@/lib/server/placement-invoice-recovery";
import { listPlacementInvoiceReserves, readPlacementInvoiceRecovery } from "@/lib/server/placement-invoice-recovery-repo";

export default async function AdminPlacementsPage({ searchParams }: { searchParams: Promise<{ reserve?: string | string[] }> }) {
  if (!(await getAdmin())) notFound();
  const { reserve } = await searchParams;
  const reference = typeof reserve === "string" ? reserve.trim().toLowerCase() : "";
  if (isPlacementReserveId(reference) && await readPlacementInvoiceRecovery(reference)) {
    redirect("/admin/placements/invoices/" + encodeURIComponent(reference));
  }
  const [people, reserves] = await Promise.all([listPlacementPeople(), listPlacementInvoiceReserves()]);
  return (
    <>
      <h1 className="adm-title">Розміщення на карті</h1>
      <p className="adm-muted">Чинні зарахування Monobank показано після банківських повернень. Ручні коригування змінюють залишок для рівня. Повернення грошей потрібно виконати окремо в банку.</p>
      <PlacementRecoveryList reserves={reserves} missingReference={reserve !== undefined} />
      <PlacementPeople initial={people} />
    </>
  );
}
