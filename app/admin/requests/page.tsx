import type { Metadata } from "next";
import { RequestsBoard } from "@/components/admin/requests/requests-board";
import { RequestsStats } from "@/components/admin/requests/requests-stats";
import { requireAdminPage } from "@/lib/server/admin-page";
import { getAdminRequestStats, listAdminRequests } from "@/lib/server/admin-requests";

export const metadata: Metadata = { title: "Запити · Findlyfy" };

const AdminRequestsPage = async ({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) => {
  await requireAdminPage();
  const { q: value } = await searchParams;
  const q = typeof value === "string" ? value.trim().slice(0, 80) : "";
  const [stats, initialPage] = await Promise.all([getAdminRequestStats(), listAdminRequests({ before: null, filter: "all", q })]);
  return (
    <>
      <h1 className="adm-title">Запити</h1>
      <RequestsStats stats={stats} />
      <section className="adm-card mt-3">
        <h2 className="adm-h2">Усі запити</h2>
        <RequestsBoard key={q} initialPage={initialPage} initialQuery={q} />
      </section>
    </>
  );
};

export default AdminRequestsPage;
