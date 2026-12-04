import { notFound } from "next/navigation";
import { adminInvites } from "@/db/schema";
import { AdminAccessForm } from "@/components/admin/access/admin-access-form";
import { isAdminOwner } from "@/lib/server/admin";
import { requireAdminPage } from "@/lib/server/admin-page";
import { getDb } from "@/lib/server/db";
export default async function AdminAccessPage() {
  const admin = await requireAdminPage();
  if (!isAdminOwner(admin)) notFound();
  return <><h1 className="adm-title">Адміністратори</h1><AdminAccessForm initial={await getDb().select().from(adminInvites)} /></>;
}
