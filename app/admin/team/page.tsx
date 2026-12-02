import Link from "next/link";
import { notFound } from "next/navigation";
import { TeamProfileForm } from "@/components/admin/team-profile-form";
import { MANAGED_LIMIT } from "@/lib/profile/managed";
import { TIER_NAMES } from "@/lib/placement/tiers";
import { getAdmin } from "@/lib/server/admin";
import { getManagedPerformer, listManagedPerformers } from "@/lib/server/managed-performer-repo";

type Props = { searchParams: Promise<{ edit?: string; saved?: string }> };

const AdminTeamPage = async ({ searchParams }: Props) => {
  if (!(await getAdmin())) notFound();
  const { edit, saved } = await searchParams;
  const [people, selected] = await Promise.all([listManagedPerformers(), edit ? getManagedPerformer(edit) : null]);
  if (edit && !selected) notFound();
  return (
    <div className="grid gap-5">
      <header>
        <h1 className="adm-title">Профілі команди</h1>
        <p className="adm-muted">Опублікований профіль видно на карті з підписом «Команда Findlyfy».</p>
        <Link className="adm-bar-link" href="/admin/team/inbox">Усі чати команди</Link>
      </header>
      {people.length === 0 ? <p className="adm-empty">Профілів команди ще немає.</p> : (
        <ul className="adm-list">
          {people.map(({ userId, name, tier, published }) => (
            <li key={userId} className="adm-item">
              <div className="adm-item-head">
                <span className="adm-item-title break-words">{name || "Без назви"}</span>
                <span className="deal-chip" data-tone={published ? "done" : "todo"}>{published ? "На карті" : "Приховано"}</span>
              </div>
              <p className="adm-item-meta">Розмір: {TIER_NAMES[tier]}</p>
              <div className="flex flex-wrap gap-2">
                <Link className="adm-bar-link" href={`/admin/team?edit=${encodeURIComponent(userId)}`} aria-current={edit === userId ? "page" : undefined}>Редагувати</Link>
                <Link className="adm-bar-link" href={`/admin/team/inbox?userId=${encodeURIComponent(userId)}`}>Чати профілю</Link>
              </div>
            </li>
          ))}
        </ul>
      )}
      <section className="adm-item grid gap-2" aria-labelledby="team-editor-title">
        <h2 id="team-editor-title" className="adm-item-title">{selected ? "Редагування профілю" : "Новий профіль"}</h2>
        {selected && <Link className="adm-bar-link justify-self-start" href="/admin/team">Створити інший профіль</Link>}
        {saved === "1" && <p className="adm-muted" role="status">Профіль збережено.</p>}
        {selected || people.length < MANAGED_LIMIT ? (
          <TeamProfileForm key={`${selected?.userId ?? "new"}:${selected?.profile?.updatedAt ?? ""}`} userId={selected?.userId ?? null} tier={selected?.tier} profile={selected?.profile} />
        ) : <p className="adm-muted">Досягнуто ліміту: {MANAGED_LIMIT} профілів.</p>}
      </section>
    </div>
  );
};

export default AdminTeamPage;
