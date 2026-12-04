"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { formatDay } from "@/lib/admin/format";
import { adminUserHref, adminUserName } from "@/lib/admin/users";
import type { AdminUsersTypes } from "@/lib/admin/users.types";
import { useAdminUsers } from "./use-admin-users";

export namespace AdminUsersListTypes {
  export type Props = { initialPage: AdminUsersTypes.Page };
}

export const AdminUsersList = ({ initialPage }: AdminUsersListTypes.Props) => {
  const { items, next, state, sentinel, rows, loadMore } = useAdminUsers(initialPage);
  if (!items.length) return <p className="adm-muted">Поки що акаунтів немає.</p>;

  return (
    <>
      <table className="w-full table-fixed border-collapse text-start text-sm">
        <caption className="sr-only">Акаунти користувачів</caption>
        <thead className="border-b border-line text-ink-muted">
          <tr>
            <th scope="col" className="py-2 pe-2 text-start font-semibold">Акаунт</th>
            <th scope="col" className="w-1/4 py-2 pe-2 text-start font-semibold wrap-anywhere">Реєстрація</th>
            <th scope="col" className="w-1/3 py-2 text-start font-semibold sm:w-1/4">Профіль</th>
          </tr>
        </thead>
        <tbody ref={rows}>
          {items.map((user) => {
            const registeredAt = new Date(user.registeredAt).toISOString();
            return (
              <tr key={user.id} className="border-b border-line last:border-b-0">
                <th scope="row" className="py-3 pe-2 text-start align-top font-semibold wrap-anywhere">
                  <Link href={adminUserHref(user.id)} prefetch={false} className="rounded-sm underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-ink">
                    {adminUserName(user.name)}
                  </Link>
                </th>
                <td className="py-3 pe-2 align-top text-ink-muted wrap-anywhere">
                  <time dateTime={registeredAt}>{formatDay(registeredAt)}</time>
                </td>
                <td className="py-3 align-top text-ink-muted wrap-anywhere">{user.published ? "Опубліковано" : "Не опубліковано"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div role="status" className="adm-muted mt-3">
        {state === "loading" && "Завантажуємо акаунти…"}
        {state === "error" && "Не вдалося завантажити акаунти. Спробуйте ще раз."}
      </div>
      {initialPage.next && (
        <Button variant="secondary" className="mt-2" aria-disabled={!next || state === "loading"} onClick={() => void loadMore(true)}>
          {next ? "Показати ще" : "Усі акаунти завантажено"}
        </Button>
      )}
      <div ref={sentinel} />
    </>
  );
};
