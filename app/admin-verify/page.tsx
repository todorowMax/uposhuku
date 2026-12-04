import { notFound, redirect } from "next/navigation";
import { FactorForm } from "@/components/admin/access/factor-form";
import { getAdmin, getAdminIdentity } from "@/lib/server/admin";
import { factorStatus } from "@/lib/server/admin-factor";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };
export default async function AdminVerifyPage() {
  const identity = await getAdminIdentity();
  if (!identity) notFound();
  if (await getAdmin()) redirect("/admin");
  const status = await factorStatus(identity);
  return <main className="adm-page p-4"><h1 className="adm-title">Підтвердження входу</h1><FactorForm email={identity.user.email} {...status} verified={false} /></main>;
}
