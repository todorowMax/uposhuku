"use client";

import { useId } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { usePlacementRecovery } from "./use-placement-recovery";

export namespace PlacementRecoveryFormTypes {
  export type Props = { invoiceId: string; linked: boolean };
}

export const PlacementRecoveryForm = ({ invoiceId, linked }: PlacementRecoveryFormTypes.Props) => {
  const bankId = useId();
  const totpId = useId();
  const { bankInvoiceId, setBankInvoiceId, totp, setTotp, busy, error, result, ready, reconcile } = usePlacementRecovery(invoiceId, linked);
  return (
    <form className="grid gap-3" onSubmit={(event) => {
      event.preventDefault();
      void reconcile();
    }}>
      {!linked && (
        <Field label="Номер рахунку Monobank" htmlFor={bankId}>
          <Input id={bankId} value={bankInvoiceId} onChange={(event) => setBankInvoiceId(event.target.value)} maxLength={128} autoComplete="off" disabled={busy} required />
        </Field>
      )}
      <Field label="Код автентифікатора" htmlFor={totpId}>
        <Input id={totpId} inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={totp} onChange={(event) => setTotp(event.target.value)} disabled={busy} required />
      </Field>
      {error && <p role="alert" className="auth-error">{error}</p>}
      <p role="status" className="adm-muted">{result}</p>
      <Button type="submit" className="w-fit" disabled={!ready}>{busy ? "Звіряємо…" : "Звірити з Monobank"}</Button>
    </form>
  );
};
