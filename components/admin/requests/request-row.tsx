"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { Badge, type BadgeTypes } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { HideReasonPanel } from "@/components/admin/hide-reason-panel";
import { TableCell, TableHeaderCell, TableRow } from "@/components/ui/table";
import { formatDay } from "@/lib/admin/format";
import { REQUEST_STATE_LABEL, type AdminRequestsTypes } from "@/lib/admin/requests";
import { adminUserHref, adminUserName } from "@/lib/admin/users";

export namespace RequestRowTypes {
  export type Props = {
    row: AdminRequestsTypes.Row;
    busy: boolean;
    onModerate: (change: { action: "hide"; reason: string } | { action: "unhide" }) => Promise<boolean>;
  };
}

const TONE: Record<AdminRequestsTypes.State, BadgeTypes.Tone> = { open: "ok", closed: "neutral", expired: "neutral", hidden: "danger" };

export const RequestRow = ({ row, busy, onModerate }: RequestRowTypes.Props) => {
  const [asking, setAsking] = useState(false);
  const action = useRef<HTMLButtonElement>(null);
  const createdAt = new Date(row.createdAt).toISOString();
  const hidden = row.state === "hidden";

  const confirmHide = async (reason: string) => {
    const done = await onModerate({ action: "hide", reason });
    if (done) {
      setAsking(false);
      // Панель причини закрилась разом із кнопкою, що мала фокус: повертаємо його на кнопку дії рядка.
      requestAnimationFrame(() => action.current?.focus());
    }
    return done;
  };

  return (
    <>
      <TableRow>
        <TableHeaderCell scope="row" className="min-w-48 font-normal">
          <p className="line-clamp-3">{row.text}</p>
          {hidden && row.hiddenReason && <p className="adm-muted mt-1">Причина: {row.hiddenReason}</p>}
        </TableHeaderCell>
        <TableCell>
          <Link href={adminUserHref(row.authorId)} prefetch={false} className="rounded-sm underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-ink">
            {adminUserName(row.authorName)}
          </Link>
        </TableCell>
        <TableCell><Badge tone={TONE[row.state]}>{REQUEST_STATE_LABEL[row.state]}</Badge></TableCell>
        <TableCell className="text-end tabular-nums">{row.responses}</TableCell>
        <TableCell className="text-ink-muted"><time dateTime={createdAt}>{formatDay(createdAt)}</time></TableCell>
        <TableCell className="pe-0 text-end">
          {hidden ? (
            <Button ref={action} variant="secondary" aria-disabled={busy} onClick={() => void (!busy && onModerate({ action: "unhide" }))}>Повернути</Button>
          ) : (
            <Button ref={action} variant="secondary" aria-expanded={asking} onClick={() => setAsking((value) => !value)}>Сховати</Button>
          )}
        </TableCell>
      </TableRow>
      {asking && (
        <TableRow>
          <TableCell colSpan={6} className="pb-4 max-sm:w-full">
            <HideReasonPanel id={row.id} busy={busy} submitLabel="Сховати запит" onSubmit={confirmHide} onCancel={() => setAsking(false)}
              note="Запит закриється: зникне зі стрічки, карти, каталогу й каналу, автор його не відновить. Повернути можна кнопкою «Повернути»." />
          </TableCell>
        </TableRow>
      )}
    </>
  );
};
