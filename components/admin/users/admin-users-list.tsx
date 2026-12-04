"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableHead, TableHeaderCell, TableRow } from "@/components/ui/table";
import { USER_FILTERS } from "@/lib/admin/users";
import type { AdminUsersTypes } from "@/lib/admin/users.types";
import { AdminUserRow } from "./admin-user-row";
import { useAdminUsers } from "./use-admin-users";

export namespace AdminUsersListTypes {
  export type Props = { initialPage: AdminUsersTypes.Page };
}

export const AdminUsersList = ({ initialPage }: AdminUsersListTypes.Props) => {
  const { items, next, state, filter, setFilter, query, setQuery, sentinel, rows, loadMore, moderate, moderating, actionError } = useAdminUsers(initialPage);

  return (
    <>
      <Input type="search" aria-label="Пошук за іменем чи поштою" placeholder="Пошук: ім'я, пошта" value={query} onChange={(event) => setQuery(event.target.value)} className="min-w-56" />
      <div role="group" aria-label="Фільтр за станом профілю" className="mt-3 flex flex-wrap gap-2">
        {USER_FILTERS.map((item) => (
          <Button key={item.value} variant={filter === item.value ? "primary" : "secondary"} aria-pressed={filter === item.value} onClick={() => setFilter(item.value)}>
            {item.label}
          </Button>
        ))}
      </div>
      <div role="status" className="adm-muted mt-3">
        {state === "loading" && "Завантажуємо акаунти…"}
        {state === "error" && "Не вдалося завантажити акаунти. Спробуйте ще раз."}
        {actionError && `Дія не виконана: ${actionError}`}
      </div>
      {items.length === 0 && state === "idle" ? (
        <p className="adm-muted mt-2">Акаунтів за цим фільтром немає.</p>
      ) : (
        <Table caption="Акаунти користувачів" className="mt-2">
          <TableHead>
            <TableRow>
              <TableHeaderCell>Акаунт</TableHeaderCell>
              <TableHeaderCell>Реєстрація</TableHeaderCell>
              <TableHeaderCell>Профіль</TableHeaderCell>
              <TableHeaderCell className="text-end"><span className="sr-only">Дії</span></TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody ref={rows}>
            {items.map((user) => (
              <AdminUserRow key={user.id} user={user} busy={moderating === user.id} onModerate={(change) => moderate(user.id, change)} />
            ))}
          </TableBody>
        </Table>
      )}
      {(next || initialPage.next) && (
        <Button variant="secondary" className="mt-3" aria-disabled={!next || state === "loading"} onClick={() => void loadMore(true)}>
          {next ? "Показати ще" : "Усі акаунти завантажено"}
        </Button>
      )}
      <div ref={sentinel} />
    </>
  );
};
