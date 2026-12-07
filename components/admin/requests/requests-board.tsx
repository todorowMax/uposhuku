"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableHead, TableHeaderCell, TableRow } from "@/components/ui/table";
import { REQUEST_FILTERS, type AdminRequestsTypes } from "@/lib/admin/requests";
import { RequestRow } from "./request-row";
import { useAdminRequests } from "./use-admin-requests";

export namespace RequestsBoardTypes {
  export type Props = { initialPage: AdminRequestsTypes.Page; initialQuery: string };
}

export const RequestsBoard = ({ initialPage, initialQuery }: RequestsBoardTypes.Props) => {
  const { items, next, state, filter, setFilter, query, setQuery, sentinel, loadMore, moderate, moderating, actionError } = useAdminRequests(initialPage, initialQuery);

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Input type="search" aria-label="Пошук за ID, текстом запиту, іменем чи поштою автора" placeholder="Пошук: ID, текст, ім'я, пошта" value={query} onChange={(event) => setQuery(event.target.value)} className="min-w-56 flex-1" />
      </div>
      <div role="group" aria-label="Фільтр за станом" className="mt-3 flex flex-wrap gap-2">
        {REQUEST_FILTERS.map((item) => (
          <Button key={item.value} variant={filter === item.value ? "primary" : "secondary"} aria-pressed={filter === item.value} onClick={() => setFilter(item.value)}>
            {item.label}
          </Button>
        ))}
      </div>
      <div role="status" className="adm-muted mt-3">
        {state === "loading" && "Завантажуємо запити…"}
        {state === "error" && "Не вдалося завантажити запити. Спробуйте ще раз."}
        {actionError && `Дія не виконана: ${actionError}`}
      </div>
      {items.length === 0 && state === "idle" ? (
        <p className="adm-muted mt-2">За цим фільтром запитів немає.</p>
      ) : (
        <Table caption="Запити користувачів" className="mt-2">
          <TableHead>
            <TableRow>
              <TableHeaderCell>Запит</TableHeaderCell>
              <TableHeaderCell>Автор</TableHeaderCell>
              <TableHeaderCell>Стан</TableHeaderCell>
              <TableHeaderCell className="text-end">Відгуки</TableHeaderCell>
              <TableHeaderCell>Дата</TableHeaderCell>
              <TableHeaderCell className="text-end"><span className="sr-only">Дії</span></TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {items.map((row) => (
              <RequestRow key={row.id} row={row} busy={moderating === row.id} onModerate={(change) => moderate(row.id, change)} />
            ))}
          </TableBody>
        </Table>
      )}
      {next && (
        <Button variant="secondary" className="mt-3" aria-disabled={state === "loading"} onClick={() => void loadMore()}>Показати ще</Button>
      )}
      <div ref={sentinel} />
    </>
  );
};
