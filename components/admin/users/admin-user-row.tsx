"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { HideReasonPanel } from "@/components/admin/hide-reason-panel";
import { Badge, type BadgeTypes } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TableCell, TableHeaderCell, TableRow } from "@/components/ui/table";
import { formatDay } from "@/lib/admin/format";
import { adminUserHref, adminUserName, USER_STATE_LABEL, userState } from "@/lib/admin/users";
import type { AdminUsersTypes } from "@/lib/admin/users.types";

export namespace AdminUserRowTypes {
  export type Props = {
    user: AdminUsersTypes.Row;
    busy: boolean;
    onModerate: (change: { action: "hide"; reason: string } | { action: "unhide" }) => Promise<boolean>;
  };
}

const TONE: Record<AdminUsersTypes.State, BadgeTypes.Tone> = { published: "ok", unpublished: "neutral", hidden: "danger" };

export const AdminUserRow = ({ user, busy, onModerate }: AdminUserRowTypes.Props) => {
  const [asking, setAsking] = useState(false);
  const action = useRef<HTMLButtonElement>(null);
  const registeredAt = new Date(user.registeredAt).toISOString();
  const state = userState(user);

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
        <TableHeaderCell scope="row" className="min-w-40">
          <Link href={adminUserHref(user.id)} prefetch={false} className="rounded-sm underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-ink">
            {adminUserName(user.name)}
          </Link>
          {state === "hidden" && user.hiddenReason && <p className="adm-muted mt-1 font-normal">Причина: {user.hiddenReason}</p>}
        </TableHeaderCell>
        <TableCell className="text-ink-muted"><time dateTime={registeredAt}>{formatDay(registeredAt)}</time></TableCell>
        <TableCell><Badge tone={TONE[state]}>{USER_STATE_LABEL[state]}</Badge></TableCell>
        <TableCell className="pe-0 text-end">
          {state === "hidden" ? (
            <Button ref={action} variant="secondary" aria-disabled={busy} onClick={() => void (!busy && onModerate({ action: "unhide" }))}>Повернути</Button>
          ) : (
            <Button ref={action} variant="secondary" aria-expanded={asking} onClick={() => setAsking((value) => !value)}>Сховати</Button>
          )}
        </TableCell>
      </TableRow>
      {asking && (
        <TableRow>
          <TableCell colSpan={4} className="pb-4 max-sm:w-full">
            <HideReasonPanel id={user.id} busy={busy} submitLabel="Сховати профіль" onSubmit={confirmHide} onCancel={() => setAsking(false)}
              note="Профіль зникне з карти, автор не зможе опублікувати його сам. Грошей це не чіпає. Повернути можна кнопкою «Повернути»." />
          </TableCell>
        </TableRow>
      )}
    </>
  );
};
