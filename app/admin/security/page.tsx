import { notFound } from "next/navigation";
import { FactorForm } from "@/components/admin/access/factor-form";
import { getAdminIdentity } from "@/lib/server/admin";
import { requireAdminPage } from "@/lib/server/admin-page";
import { factorStatus } from "@/lib/server/admin-factor";
export default async function AdminSecurityPage() {
  await requireAdminPage();
  const identity = await getAdminIdentity();
  if (!identity) notFound();
  const status = await factorStatus(identity);
  return <><h1 className="adm-title">Моя безпека</h1><FactorForm email={identity.user.email} {...status} verified /></>;
}
