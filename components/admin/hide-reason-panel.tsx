"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { HIDE_REASON_MAX } from "@/lib/admin/requests";

export namespace HideReasonPanelTypes {
  export type Props = {
    id: string;
    busy: boolean;
    submitLabel: string;
    note: string;
    onSubmit: (reason: string) => Promise<boolean>;
    onCancel: () => void;
  };
}

/** Поле причини приховування в рядку таблиці (запит чи профіль): причину бачать лише адміністратори. */
export const HideReasonPanel = ({ id, busy, submitLabel, note, onSubmit, onCancel }: HideReasonPanelTypes.Props) => {
  const [reason, setReason] = useState("");
  const valid = reason.trim().length >= 3;
  return (
    <>
      <label htmlFor={`hide-${id}`} className="adm-muted block">Причина приховування (її бачать лише адміністратори)</label>
      <Textarea id={`hide-${id}`} rows={2} maxLength={HIDE_REASON_MAX} value={reason} onChange={(event) => setReason(event.target.value)} className="mt-1" />
      <div className="mt-2 flex flex-wrap gap-2">
        <Button aria-disabled={!valid || busy} onClick={() => void (valid && !busy && onSubmit(reason.trim()))}>{submitLabel}</Button>
        <Button variant="secondary" onClick={onCancel}>Скасувати</Button>
      </div>
      <p className="adm-muted mt-2">{note}</p>
    </>
  );
};
