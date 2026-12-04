"use client";

import Link from "next/link";
import { useState } from "react";
import { Badge, type BadgeTypes } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { TableCell, TableHeaderCell, TableRow } from "@/components/ui/table";
import { formatDay } from "@/lib/admin/format";
import { HIDE_REASON_MAX, REQUEST_STATE_LABEL, type AdminRequestsTypes } from "@/lib/admin/requests";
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
  const [reason, setReason] = useState("");
  const createdAt = new Date(row.createdAt).toISOString();
  const hidden = row.state === "hidden";
  const valid = reason.trim().length >= 3;

  const confirmHide = async () => {
    if (await onModerate({ action: "hide", reason: reason.trim() })) {
      setAsking(false);
      setReason("");
    }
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
            <Button variant="secondary" aria-disabled={busy} onClick={() => void (!busy && onModerate({ action: "unhide" }))}>Повернути</Button>
          ) : (
            <Button variant="secondary" aria-expanded={asking} onClick={() => setAsking((value) => !value)}>Сховати</Button>
          )}
        </TableCell>
      </TableRow>
      {asking && (
        <TableRow>
          <TableCell colSpan={6} className="pb-4">
            <label htmlFor={`hide-${row.id}`} className="adm-muted block">Причина приховування (її бачать лише адміністратори)</label>
            <Textarea id={`hide-${row.id}`} rows={2} maxLength={HIDE_REASON_MAX} value={reason} onChange={(event) => setReason(event.target.value)} className="mt-1" />
            <div className="mt-2 flex flex-wrap gap-2">
              <Button aria-disabled={!valid || busy} onClick={() => void (valid && !busy && confirmHide())}>Сховати запит</Button>
              <Button variant="secondary" onClick={() => setAsking(false)}>Скасувати</Button>
            </div>
            <p className="adm-muted mt-2">Запит закриється: зникне зі стрічки, карти, каталогу й каналу, автор його не відновить. Повернути можна кнопкою «Повернути».</p>
          </TableCell>
        </TableRow>
      )}
    </>
  );
};
